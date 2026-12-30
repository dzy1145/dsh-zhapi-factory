"""Workflow model. Connections route one copy to one free downstream node."""
from __future__ import annotations

import math
import time
from uuid import uuid4

from .agents import MODELS, Issue
from .media import ARCHIVE, OUTPUT, number_name
from .writing import PROMPTS, field, valid_story

SUCCESSORS = {
    "writer": ("desk", "editor", "producer"),
    "desk": ("editor", "producer"),
    "editor": ("desk", "editor", "producer"),
    "producer": ("out",),
    "out": ("douyin", "archive"),
    "douyin": ("archive",),
    "archive": (),
}
ROLES = {"writer": "编剧", "editor": "改稿", "producer": "制作", "out": OUTPUT,
         "archive": ARCHIVE, "desk": "剧本审阅", "douyin": "抖音发布"}
ACTIONS = {"writing": "创作剧本", "init": "初始化", "learning": "提炼偏好", "editing": "改稿", "copying": "核验原片",
           "producing": "制作", "checking": "验收成片", "delivering": "输出", "archiving": "归档",
           "login": "连接抖音", "account": "核对抖音号", "manage": "作品管理", "posting": "准备投稿",
           "lookup": "核实发布状态"}
EFFORTS = ["low", "medium", "high", "xhigh", "max"]


def now():
    return time.time_ns() // 1_000_000


def ident():
    return uuid4().hex[:16]


def required(value, message):
    if not value:
        raise Issue(message)


def integer(value, low, high, label):
    required(type(value) is int and low <= value <= high, f"{label}需为 {low}～{high} 的整数")
    return value


def node(state, nid):
    result = next((n for n in state["nodes"] if n["id"] == nid), None)
    if result is None:
        raise Issue("节点不存在，请刷新")
    return result


def card(state, cid):
    result = next((c for c in state["cards"] if c["id"] == cid), None)
    if result is None:
        raise Issue("找不到这张卡片")
    return result


def log(state, text, kind="ok", cid=None):
    state["events"].insert(0, {"id": ident(), "time": now(), "text": text, "kind": kind, "card": cid})
    del state["events"][150:]


def touch(c):
    c.update(version=c.get("version", 0)+1, updated=now())


def make_node(role, name, x, y, provider=None, nid=None, session=None):
    item = dict(id=nid or ident(), role=role, name=name, x=x, y=y, enabled=True,
                review=role == "desk", initialized=True, last=0, error="", version=1)
    if role in PROMPTS:
        item.update(provider=provider, model="自动", effort="high",
                    session=session, learn=False, examples=[], guidance="", signature="", revisions=[],
                    prompt=PROMPTS[role])
    if role == "writer":
        item.update(count=5, min=400, max=600)
    if role == "producer":
        item.update(seconds=100, voice="系统中文语音", quality="标准", director="DSH 分镜")
    return item


def create(existing=()):
    nodes = [make_node("writer", "小镇编剧", 0, 98, "dsh", "writer"),
             make_node("desk", "剧本审阅", 254, 98, nid="desk")]
    for i in range(1, 4):
        nodes.append(make_node("producer", "制作 " + str(i).zfill(2), 518, (i-1) * 98, "dsh", "p"+str(i)))
    nodes += [make_node("out", OUTPUT, 786, 98, nid="out"), make_node("archive", ARCHIVE, 1034, 98, nid="archive")]
    routes = [("writer", "desk"), ("out", "archive")]
    for target in ("p1", "p2", "p3"):
        routes.extend([("desk", target), (target, "out")])
    state = dict(rev=0, graphRev=0, paused=False, limit=3, nextNumber=1, serial=0, nodes=nodes,
                 edges=[dict(source=s, target=t, enabled=True) for s, t in routes],
                 cards=list(existing), jobs={}, events=[])
    install_douyin(state, new=True)
    return state


def install_douyin(state, new=False):
    """Split the old archive connection once, preserving disconnected and paused workflows."""
    from .accounts import install
    if any(n["id"] == "douyin" for n in state["nodes"]):
        return install(state)
    out, archive = node(state, "out"), node(state, "archive")
    old = connected(state, "out", "archive")
    x, y = out["x"] + 248, out["y"]
    if archive["x"] == x and archive["y"] == y:
        archive["x"] = x + 248
    while any(abs(n["x"]-x) < 194 and abs(n["y"]-y) < 76 for n in state["nodes"]):
        y += 98
    title = "抖音发布"
    while any(n["name"] == title for n in state["nodes"]):
        title += "端"
    n = make_node("douyin", title, x, y, nid="douyin")
    n["review"] = True
    state["nodes"].insert(state["nodes"].index(archive), n)
    if old:
        old["target"] = "douyin"
        state["edges"].append(dict(source="douyin", target="archive", enabled=old["enabled"]))
    install(state)
    if not new:
        state["graphRev"] += 1


def connected(state, src, dst):
    return next((e for e in state["edges"] if e["source"] == src and e["target"] == dst), None)


def connect(state, src, dst):
    start, end = node(state, src), node(state, dst)
    required(start["role"] != "archive" and end["role"] in SUCCESSORS[start["role"]], "两端的内容类型不匹配")
    required(not connected(state, src, dst), "这条连线已存在")
    stack, visited = [dst], set()
    while stack:
        item = stack.pop()
        if item in visited:
            continue
        required(item != src, "这条连线会形成循环")
        visited.add(item)
        stack.extend(e["target"] for e in state["edges"] if e["source"] == item)
    state["edges"].append({"source": src, "target": dst, "enabled": True})


def outgoing(state, src, enabled=True):
    return [node(state, e["target"]) for e in state["edges"]
            if e["source"] == src and (not enabled or e["enabled"])]


def position(n, obj):
    for k in ("x", "y"):
        v = obj[k]
        required(type(v) in (int, float) and math.isfinite(v) and abs(v) <= 50000, "节点位置超出画布")
        n[k] = round(v)


def configure(state, n, data):
    if n["role"] == "douyin":
        required("review" not in data, "请在抖音发布规则中设置自动发布")
    if "name" in data:
        name = field(data["name"], "名称", 22)
        required(all(x == n or x["name"] != name for x in state["nodes"]), "名称已被占用")
        n["name"] = name
    for k in ("enabled", "review", "learn"):
        if k in data and k in n:
            required(isinstance(data[k], bool), "开关参数错误")
            n[k] = data[k]
    if n["role"] in PROMPTS:
        if "model" in data:
            required(data["model"] == n["model"] or data["model"] in MODELS[n["provider"]], "模型不可用")
            n["model"] = data["model"]
        if "effort" in data:
            required(data["effort"] in EFFORTS, "推理强度无效")
            n["effort"] = data["effort"]
        if "prompt" in data:
            n["prompt"] = field(data["prompt"], "提示词", 16000)
        if "examples" in data:
            ids = data["examples"]
            required(isinstance(ids, list) and len(ids) <= 12, "最多选择 12 个样本")
            for cid in ids:
                required(card(state, cid)["liked"], "样本已取消喜欢")
            n["examples"] = list(dict.fromkeys(ids))
    if n["role"] == "writer":
        n["count"] = integer(data.get("count", n["count"]), 1, 10, "批量")
        n["min"] = integer(data.get("min", n["min"]), 150, 1200, "最少字数")
        n["max"] = integer(data.get("max", n["max"]), n["min"], 1500, "最多字数")
    if n["role"] == "producer":
        n["seconds"] = integer(data.get("seconds", n["seconds"]), 20, 240, "目标秒数")
        for key, options in {"director": ("DSH 分镜", "本地分镜"), "quality": ("标准", "精细"),
                             "voice": ("系统中文语音", "云希", "晓晓", "云扬")}.items():
            if key in data:
                required(data[key] in options, "制作参数无效")
                n[key] = data[key]
    n["version"] += 1


def set_after(state, c, n):
    """Complete a node and latch its review decision. Later toggles do not approve old cards."""
    state["serial"] += 1
    c.update(at=n["id"], order=state["serial"], target="", error="", phase="", failedStep="", failedNode="")
    if n["review"]:
        c["state"] = "filmReview" if c.get("hash") else "review"
    else:
        c["state"] = "queued"
    touch(c)


def add_stories(state, source, stories, batch=None, manual=False):
    batch = batch or ident()
    existing = {"".join(c["story"]["narration"].split()) for c in state["cards"] if c["state"] != "rejected"}
    incoming = []
    for story in stories:
        body = "".join(story["narration"].split())
        required(body not in existing, "已有相同旁白的剧本，未重复入库")
        existing.add(body)
        c = dict(id=ident(), story=story, source=source["id"], created=now(), liked=False, batch=batch,
                 versions=[], version=0, producer="")
        set_after(state, c, source)
        if manual:
            c["state"] = "review"
        incoming.append(c)
    state["cards"][:0] = incoming
    log(state, f"{source['name']} · {len(incoming)} 篇新剧本")
    return incoming


def change_story(c, value):
    new = valid_story(value)
    if new != c["story"]:
        c["versions"].insert(0, c["story"])
        c["story"] = new
        touch(c)


def idle(state, n):
    return n["id"] not in state["jobs"] and n["enabled"] and n.get("initialized", True)


def assign(state, n, kind, c=None, slot=None, **params):
    slot = slot or n["id"]
    required(slot not in state["jobs"], "节点正在运行")
    task = dict(id=ident(), node=n["id"], kind=kind, start=now(), phase=ACTIONS[kind], **params)
    n.update(error="", last=now())
    if c:
        task["card"] = c["id"]
        c.update(state=kind, error="", phase=ACTIONS[kind])
        if kind == "producing":
            if not c.get("number"):
                c.update(number=state["nextNumber"], clip=f"zf{state['nextNumber']:03d}_{ident()[:10]}")
                state["nextNumber"] += 1
            c["producer"] = n["name"]
        touch(c)
    state["jobs"][slot] = task
    log(state, f"{n['name']} · {ACTIONS[kind]}" + (f"《{c['story']['title']}》" if c else ""), "start", task.get("card"))
    return task


def eligible(state, c):
    current = node(state, c["at"])
    if not current["enabled"]:
        return []
    options = [n for n in outgoing(state, current["id"]) if
               (n["enabled"] if n["role"] == "douyin" and c["state"] == "receipt" else
                idle(state, n) and not n.get("blocked"))
               and (not c.get("target") or n["id"] == c["target"])]
    if sum(t["kind"] == "producing" for t in state["jobs"].values()) >= state["limit"]:
        options = [n for n in options if n["role"] != "producer"]
    return sorted(options, key=lambda n: n["last"])


def schedule(state):
    """Claim work in FIFO order. The store transaction happens before launching any processes."""
    if state["paused"]:
        return []
    result = []
    pending = sorted((c for c in state["cards"] if c["state"] in ("queued", "receipt")),
                     key=lambda c: c["order"])
    for c in pending:
        if c["state"] == "receipt" and any(t.get("card") == c["id"] for t in state["jobs"].values()):
            continue
        for _ in range(len(state["nodes"]) + 1):
            if c["state"] not in ("queued", "receipt"):
                break
            at = node(state, c["at"])
            if at["role"] == "out" and c["state"] == "queued":
                if idle(state, at):
                    kind = "copying" if c.get("original") and not c.get("hash") else "delivering"
                    result.append(assign(state, at, kind, c))
                break
            available = eligible(state, c)
            if not available:
                break
            n = available[0]
            role = n["role"]
            if role in ("out", "desk"):
                set_after(state, c, n)
                continue
            if role == "douyin":
                # A verified external receipt must never become a fresh submission.
                required(c["state"] == "receipt", "成片尚未输出")
                c["at"] = n["id"]
                touch(c)
                continue
            if role == "archive":
                if not c.get("confirmed") and n["review"]:
                    break
                result.append(assign(state, n, "archiving", c))
            else:
                result.append(assign(state, n, "producing" if role == "producer" else "editing", c))
            break
    return result


def fail(state, task, message):
    if task["node"] == "douyin":
        from .publishing import interrupted
        interrupted(state, task, message)
        return
    n = node(state, task["node"])
    n.update(error=message, failed=task["kind"])
    if task["kind"] == "init":
        n["initialized"] = False
    if task["kind"] in ("producing", "editing", "checking") and not task.get("manual"):
        n["blocked"] = True
    if task.get("card"):
        c = card(state, task["card"])
        if task.get("manual") and task["kind"] == "editing":
            c.update(state="review", phase="", error=message)
        else:
            c.update(state="failed", failedStep=task["kind"], failedNode=n["id"], phase="", error=message)
        touch(c)
    state["jobs"].pop(n["id"], None)
    log(state, n["name"] + " · " + message, "error", task.get("card"))


def retry(state, c, verify_only=False, destination=None):
    step = c["failedStep"]
    n = node(state, c["failedNode"])
    required(not state["paused"], "请先恢复调度")
    if step in ("producing", "editing", "checking") and not verify_only:
        dest = node(state, destination) if destination else n
        route = connected(state, c["at"], dest["id"])
        required(dest["role"] == n["role"] and dest["enabled"] and dest["initialized"], "请选可用的同类节点")
        required(route and route["enabled"], "重试节点未接通")
        dest.update(blocked=False, error="")
        c.update(state="queued", target=dest["id"], error="", failedNode="", failedStep="")
        log(state, dest["name"] + " · 重新排队《" + c["story"]["title"] + "》", cid=c["id"])
        return
    required(idle(state, n), "节点已暂停或正忙")
    if verify_only:
        required(step in ("producing", "checking"), "只能核验制作任务")
        step = "checking"
    if step == "archiving":
        c.update(state="receipt", error="")
        touch(c)
        return
    assign(state, n, step, c)


def card_action(state, data):
    c = card(state, data["id"])
    action = data["action"]
    title = "《" + c["story"]["title"] + "》"
    status = c["state"]
    if action == "like":
        required(isinstance(data.get("liked"), bool), "喜欢状态无效")
        c.update(liked=data["liked"], likedAt=now())
        return
    if action == "receipt":
        from .publishing import receipt
        return receipt(state, c, data)
    required(c["version"] == data.get("version"), "卡片已有变化，请重新打开")
    if action == "copyOriginal":
        required(status == "history", "仅限历史成片")
        required(not any(x.get("original") == c["id"] for x in state["cards"]), "这部成片已加入工厂")
        state["serial"] += 1
        new = dict(id=ident(), original=c["id"], story=c["story"], at="out", state="queued", producer=c["producer"],
                   order=state["serial"], created=now(), version=1, liked=False, number=state["nextNumber"], versions=[])
        state["nextNumber"] += 1
        state["cards"].insert(0, new)
        log(state, title + " 已加入输出队列，原片保留", cid=new["id"])
        return
    if action == "edit":
        required(status == "review", "只能编辑待审剧本")
        change_story(c, data["story"])
        log(state, title + " 已保存修改", cid=c["id"])
    elif action == "approve":
        required(status in ("review", "filmReview"), "这张卡片已经处理")
        if status == "review" and "story" in data:
            change_story(c, data["story"])
        state["serial"] += 1
        c.update(state="queued", order=state["serial"], error="")
        if data.get("target"):
            required(connected(state, c["at"], data["target"]), "该节点未连接")
            c["target"] = data["target"]
        log(state, title + " 已批准", cid=c["id"])
    elif action == "reject":
        required(status in ("review", "filmReview"), "只能退回待审卡片")
        c["state"] = "rejected"
        log(state, title + " 已退回", cid=c["id"])
    elif action == "restore":
        required(status in ("rejected", "queued"), "任务已启动")
        required(not c.get("original") or c.get("hash"), "原片尚未通过验收")
        c.update(state="filmReview" if c.get("hash") else "review", target="")
    elif action == "queue":
        required(status == "queued", "任务已启动")
        if "target" in data:
            dest = data["target"]
            required(not dest or connected(state, c["at"], dest), "未连接所选节点")
            c["target"] = dest
        if data.get("first"):
            c["order"] = min(x["order"] for x in state["cards"] if x["state"] == "queued") - 1
    elif action in ("retry", "verify"):
        required(status == "failed", "任务状态已变化")
        retry(state, c, action == "verify", data.get("target"))
    else:
        raise Issue("未知卡片操作")
    touch(c)
