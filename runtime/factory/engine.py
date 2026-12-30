"""SQLite-backed scheduler with atomic graph edits and one outstanding turn per conversation."""
from __future__ import annotations

import copy
import json
import sqlite3
import threading

from . import accounts, agents, creator, publishing
from .agents import Issue, ROOT, clean_error, packed
from .control import operate
from .graph import (add_stories, card, change_story, create, fail, log, node, now, required,
                    schedule, set_after, touch, install_douyin)
from .media import Media, inside
from .writing import (STORY_SHAPE, batch_schema, editing_task, field, learning_material, learning_task,
                      obj, orientation, parse_batch, valid_story, writing_task)


class Store:
    def __init__(self, media):
        self.lock = threading.Condition()
        self.path = inside(media.root, ".factory", "factory.sqlite3")
        self.db = sqlite3.connect(self.path, timeout=10, check_same_thread=False)
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.execute("PRAGMA synchronous=FULL")
        self.db.execute("CREATE TABLE IF NOT EXISTS snapshots(rev INTEGER PRIMARY KEY, body TEXT NOT NULL)")
        row = self.db.execute("SELECT body FROM snapshots ORDER BY rev DESC LIMIT 1").fetchone()
        if row:
            self.state = json.loads(row[0])
            if "accounts" in self.state:
                accounts.install(self.state)
            else:
                self.change(install_douyin)
            if self.state["jobs"]:
                def recover(s):
                    for task in list(s["jobs"].values()):
                        fail(s, task, "上次运行中断，已保留进度，请核实后重试")
                self.change(recover)
        else:
            self.state = create(media.existing())
            self.change(lambda s: log(s, "已载入生产线"))

    def change(self, update):
        with self.lock:
            state = copy.deepcopy(self.state)
            result = update(state)
            accounts.project(state)
            if state == self.state:
                return result
            state["rev"] += 1
            with self.db:
                self.db.execute("INSERT INTO snapshots VALUES(?,?)", (state["rev"], packed(accounts.snapshot(state))))
                self.db.execute("DELETE FROM snapshots WHERE rev <= ?", (state["rev"] - 12,))
            self.state = state
            self.lock.notify_all()
            return result

    def get(self, after=-1, wait=0):
        with self.lock:
            if wait and self.state["rev"] == after:
                self.lock.wait_for(lambda: self.state["rev"] != after, timeout=wait)
            return self.state if self.state["rev"] != after else None

    def close(self):
        with self.lock:
            self.db.close()


class Factory:
    def __init__(self, root=ROOT, *, client=agents.ask, media=None, run=True, publisher=creator.execute):
        self.media = media or Media(root)
        self.store = Store(self.media)
        self.client = client
        self.publisher = publisher
        self.running = run
        self.event = threading.Event()
        self.workers = {}
        self.mutex = threading.RLock()
        self.loop = None
        if run:
            self.loop = threading.Thread(target=self._dispatch, name="factory-dispatch", daemon=True)
            self.loop.start()
            self.event.set()

    def close(self):
        with self.mutex:
            required(not self.store.get()["jobs"], "仍有任务运行，暂停调度后请等当前任务结束")
            self.running = False
        self.event.set()
        if self.loop:
            self.loop.join(3)
        self.store.close()

    def state(self, after=-1, wait=0):
        return self.store.get(after, wait)

    def action(self, request):
        with self.mutex:
            required(self.running or self.loop is None, "服务已停止")
            if request["action"] == "stop":
                task = self.state()["jobs"].get(request["id"])
                required(task and task["id"] == request.get("job"), "任务已变化")
                required(task["kind"] in ("writing", "init", "editing", "learning", "producing",
                                          "login", "account", "manage", "posting", "lookup"), "正在验收或转移，不可中断")
                if task["kind"] == "posting":
                    required((accounts.post(card(self.state(), task["card"]), accounts.owner(self.state(), task)) or {}).get("status") == "uploading",
                             "已经提交，请等待抖音回执")
                required(task["id"] in self.workers, "任务正在启动")
                self.workers[task["id"]].set()
            else:
                self.store.change(lambda s: operate(s, request))
            self.event.set()
            return self.state()

    def progress(self):
        s = self.state()
        counts = {}
        for task in s["jobs"].values():
            if task["kind"] == "producing":
                try:
                    data = self.media.render_progress(card(s, task["card"]))
                    if data:
                        counts[task["id"]] = data
                except (OSError, ValueError, KeyError, TypeError, OverflowError):
                    continue  # timings.json can still be in the process of being written.
        return counts

    def reconcile(self):
        changes = {}
        for c in self.state()["cards"]:
            if c["state"] != "ready":
                continue
            try:
                status = self.media.external_state(c)
            except (OSError, Issue):
                continue  # publisher may have an exclusive handle open
            if status != c.get("fileIssue", ""):
                changes[c["id"]] = status
        if not changes:
            return

        def apply(s):
            for cid, status in changes.items():
                c = card(s, cid)
                if c["state"] != "ready":
                    continue
                if status == "moved":
                    if any(q["status"] in publishing.ACTIVE for q in c.get("posts", {}).values()):
                        c["fileIssue"] = "原片已被移走，请先核实抖音发布状态"
                        c["relocated"] = True
                        continue
                    if len(accounts.active(s)) == 1:
                        p = s["publishing"]
                        c.setdefault("posts", {})[p["id"]] = accounts.manual_post(c, p)
                    c.update(fileIssue="", relocated=True, state="receipt", confirmed=False)
                    log(s, c["filename"] + " · 已核实外部移片", cid=cid)
                else:
                    c["fileIssue"] = status
                    c.pop("relocated", None)
                    if status:
                        log(s, c["filename"] + " · " + status, "error", cid)
                touch(c)
        with self.mutex:
            if self.running:
                self.store.change(apply)

    def _dispatch(self):
        while self.running:
            if not self.event.wait(timeout=publishing.wake_after(self.state())):
                self.reconcile()
            self.event.clear()
            with self.mutex:
                if not self.running:
                    return
                self.store.change(schedule)
                self.store.change(publishing.dispatch_all)
                for task in list(self.state()["jobs"].values()):
                    key = task["id"]
                    if key in self.workers:
                        continue
                    stop = threading.Event()
                    self.workers[key] = stop
                    threading.Thread(target=self._execute, args=(task, stop),
                                     name="factory-" + key, daemon=True).start()

    def _execute(self, task, stop):
        nid, key = task["node"], task["id"]

        def update(fn):
            def apply(s):
                current = s["jobs"].get(accounts.slot(s, task["accountId"]) if nid == "douyin" else nid)
                required(current and current["id"] == key, "已忽略过期任务")
                n = node(s, nid)
                c = card(s, current["card"]) if current.get("card") else None
                fn(s, n, c, current)
            self.store.change(apply)

        def on_id(session):
            def attach(s, n, c, job):
                required(not n.get("session") or n["session"] == session, "会话编号变化")
                required(not any(x["id"] != nid and x.get("session") == session for x in s["nodes"]), "会话已绑定")
                n["session"] = session
            update(attach)
            worker["session"] = session

        def progress(value):
            def phase(s, n, c, job):
                job["phase"] = value
                if c and nid != "douyin":
                    c["phase"] = value
            update(phase)

        def invoke(prompt, schema=None, produce=False):
            result = self.client(worker, prompt, schema, on_id=on_id, progress=progress, stop=stop, produce=produce)
            if stop.is_set():
                raise Issue("任务已停止")
            return result

        kind = task["kind"]
        try:
            snapshot = self.state()
            worker = copy.deepcopy(node(snapshot, nid))
            item = card(snapshot, task["card"]) if task.get("card") else None
            if nid == "douyin":
                def checkpoint(stage):
                    with self.mutex:
                        required(not stop.is_set(), "投稿已停止")
                        update(lambda s, n, c, job: publishing.checkpoint(s, c, job, stage))
                profile = accounts.owner(snapshot, task)
                if item:
                    item = dict(item, post=accounts.post(item, profile))
                response = self.publisher(self.media, profile, task, item,
                                          progress=progress, checkpoint=checkpoint, stop=stop)
                update(lambda s, n, c, job: publishing.complete(s, c, job, response))
                return
            result = {}
            if worker.get("learn") and kind in ("learning", "writing", "editing", "producing"):
                samples, sig = learning_material(worker, snapshot["cards"])
                if samples and (sig != worker.get("signature") or kind == "learning"):
                    progress("提炼喜欢的风格")
                    response = invoke(learning_task(worker, samples), obj({"guidance": {"type": "string"}}))
                    text = field(response.get("guidance"), "偏好摘要", 1000)
                    worker.update(guidance=text, signature=sig)

                    def save(s, n, c, job):
                        n.update(guidance=text, signature=sig)
                        n["revisions"].insert(0, dict(time=now(), text=text, count=len(samples)))
                        del n["revisions"][15:]
                        log(s, n["name"] + " · 已更新偏好")
                    update(save)
                elif not samples:
                    worker["guidance"] = ""
            if kind == "init":
                response = invoke(orientation(worker))
                required(worker.get("session") and response and "就绪" in response, "未收到初始化确认，请重试")
            elif kind == "writing":
                seen = [x["story"]["title"] + "（" + x["story"]["rule"][:80] + "）"
                        for x in snapshot["cards"] if x["state"] != "rejected"]
                prompt = writing_task(worker, task["count"], task["topic"], seen[:60])
                result["stories"] = parse_batch(invoke(prompt, batch_schema(task["count"])), task["count"])
            elif kind == "editing":
                prompt = editing_task(worker, item["story"], task.get("note", ""))
                result["story"] = valid_story(invoke(prompt, obj(STORY_SHAPE)))
            elif kind == "copying":
                result = self.media.copy_original(item, card(snapshot, item["original"]))
            elif kind in ("producing", "checking"):
                if kind == "producing":
                    from .studio import produce
                    produce(self.media.root, item, worker, invoke, progress, stop)
                progress("全片解码与字幕校验")
                result = self.media.verify(item)
            elif kind == "delivering":
                if not item.get("cleaned"):
                    progress("归档制作工程")
                    info = self.media.clean(item)
                    update(lambda s, n, c, job: c.update(cleaned=True, **info))
                progress("写入待发布目录")
                result["filename"] = self.media.move(item)
            elif kind == "archiving":
                progress("核对文件与回执")
                result["filename"] = self.media.move(item, publish=True)
            elif kind != "learning":
                raise Issue("未知任务类型")

            def complete(s, n, c, job):
                s["jobs"].pop(nid)
                n.update(error="", failed="", initialized=True, blocked=False)
                if kind == "writing":
                    add_stories(s, n, result["stories"], batch=key)
                elif kind == "editing":
                    change_story(c, result["story"])
                    if task.get("manual"):
                        c.update(state="review", phase="", error="")
                        touch(c)
                    else:
                        set_after(s, c, n)
                    log(s, f"《{c['story']['title']}》已改稿", cid=c["id"])
                elif kind in ("producing", "checking", "copying"):
                    c.update(result)
                    set_after(s, c, n)
                    log(s, f"《{c['story']['title']}》通过高清验收", cid=c["id"])
                elif kind in ("delivering", "archiving"):
                    published = kind == "archiving"
                    c.update(result, state="published" if published else "ready", phase="", error="",
                             failedStep="", failedNode="", target="")
                    if published:
                        c.update(publishedAt=now(), fileIssue="")
                    else:
                        publishing.new_output(s, c)
                    touch(c)
                    log(s, result["filename"] + (" 已归档" if published else " 已输出"), cid=c["id"])
                elif kind == "init":
                    log(s, n["name"] + " · 会话已就绪")
            update(complete)
        except Exception as exc:
            if nid == "douyin":
                update(lambda s, n, c, job: publishing.interrupted(s, job, clean_error(exc),
                                                                 auth=isinstance(exc, creator.LoginNeeded)))
            else:
                update(lambda s, n, c, job: fail(s, job, clean_error(exc)))
        finally:
            with self.mutex:
                self.workers.pop(key, None)
            self.event.set()
