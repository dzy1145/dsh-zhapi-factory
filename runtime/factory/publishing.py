"""Durable posting plans. Only a reconciled work or a human receipt can start archival."""
from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone

from . import accounts
from .agents import Issue
from .graph import assign, card, connected, ident, log, node, now, required, touch
from .media import number_name
from .writing import field

CST = timezone(timedelta(hours=8))
MINUTE = 60_000
DAY = MINUTE * 1440
LOCAL_GRACE = MINUTE * 10
# Verified on this creator account. Keep one minute inside the outer boundary.
NATIVE_LEAD = 120 * MINUTE
NATIVE_WINDOW = 14 * DAY - MINUTE
MODES = ("now", "native", "local")
EDITABLE = ("queued", "error", "cancelled")
SUBMITTED = ("submitted", "scheduled", "review", "uncertain")
ACTIVE = ("queued", "uploading", "submitting", *SUBMITTED)
MEDIA_STATES = ("ready", "receipt", "published")
ACTIONS = ("dyAdd", "dySelect", "dyRemove", "dyLogin", "dyAccount", "dyManage", "dyDisconnect", "dySettings",
           "dyQueue", "dyCancel", "dyLookup", "dyRelease")


def route(s):
    wire = connected(s, "out", "douyin")
    return bool(wire and wire["enabled"] and node(s, "out")["enabled"] and node(s, "douyin")["enabled"])


def status(c):
    return c.get("post", {}).get("status", "")


def when_text(ms):
    return datetime.fromtimestamp(ms / 1000, CST).strftime("%Y-%m-%d %H:%M")


def next_slot(s, instant, p=None):
    p = p or s["publishing"]
    start = instant + (150 if p["mode"] == "native" else 1) * MINUTE
    dt = datetime.fromtimestamp(start / 1000, CST)
    used = {q["when"] for c in s["cards"] if (q := accounts.post(c, p)) and q["status"] in ACTIVE}
    for i in range(len(used) + 2):
        for slot in p["slots"]:
            hour, minute = map(int, slot.split(":"))
            at = (dt + timedelta(days=i)).replace(hour=hour, minute=minute, second=0, microsecond=0)
            ms = int(at.timestamp() * 1000)
            if ms >= start and ms not in used:
                return ms
    raise Issue("没有可用的发布时间")


def template(text, c):
    values = {"标题": c["story"]["title"], "编号": f"{c['number']:03d}", "设定": c["story"].get("rule", "")}
    return re.sub(r"\{(标题|编号|设定)\}", lambda m: values[m[1]], text).strip()


def validate_copy(title, caption):
    title = field(title, "作品标题", 30)
    caption = field(caption, "作品描述", 1000)
    required(not re.search(r"[\x00-\x1f]", title), "作品标题不能换行")
    required(not re.search(r"[\x00-\x09\x0b-\x1f]", caption), "作品描述含有无效字符")
    return title, caption


def queue(s, c, form, *, automatic=False, p=None):
    p = p or s["publishing"]
    required(p["account"] and p["connected"], "请先连接抖音账号")
    required(route(s), "请接通待发布与抖音节点")
    required(c["state"] in MEDIA_STATES and c.get("hash") and not c.get("fileIssue"), "成片不可用")
    required(number_name(c) == c["filename"], "文件名与成片编号不符")
    current = accounts.post(c, p)
    required(not current or current["status"] in EDITABLE, "作品已提交或正在处理，不能重复发布")
    instant = now()
    mode = form["mode"]
    required(mode in MODES, "发布方式无效")
    when = form.get("when", 0)
    if mode == "now":
        required(type(when) is int and when == 0, "立即发布不能附带时间")
    else:
        required(type(when) is int and when % MINUTE == 0 and instant < when < instant + DAY*366,
                 "请选未来一年内的北京时间，精确到分钟")
        if mode == "native":
            required(when > instant + NATIVE_LEAD, "抖音定时需提前 2 小时，可改用本机定时")
    title, caption = validate_copy(form["title"], form["caption"])
    for other in s["cards"]:
        o = accounts.post(other, p)
        if other is c or not o or o["account"] != p["account"] or o["status"] in ("error", "cancelled"):
            continue
        required(other.get("hash") != c["hash"], "这个文件已安排过抖音发布")
        required(o["title"] != title, "标题已使用，请保留集数以便核对发布结果")
        if when and o["status"] in ACTIVE:
            required(when != o["when"], "这个时间已排入其他作品")
    # Queue distant dates locally until the native scheduling window is near.
    start = when if mode == "local" else max(instant, when - NATIVE_WINDOW)
    c.setdefault("posts", {})[p["id"]] = dict(id=ident(), account=p["account"], title=title, caption=caption, mode=mode,
                     when=when, start=start, created=instant, status="queued", error="", checks=0,
                     nextCheck=0, automatic=automatic, fileHash=c["hash"])
    c.get("publishIssues", {}).pop(p["id"], None)
    accounts.project(s)
    touch(c)
    label = {"now": "立即发布", "local": "本机定时", "native": "抖音定时"}[mode]
    log(s, f"@{p['account']} · 《{title}》 · {label}" + (" " + when_text(when) if when else ""), cid=c["id"])


def new_output(s, c):
    """Applied only in the transaction that first delivers a newly rendered film."""
    if c.get("original") or not route(s):
        return
    for p in accounts.active(s):
        if not p["auto"] or accounts.post(c, p):
            continue
        try:
            when = 0 if p["mode"] == "now" else next_slot(s, now(), p)
            queue(s, c, dict(mode=p["mode"], when=when, title=template(p["title"], c),
                             caption=template(p["caption"], c)), automatic=True, p=p)
        except Issue as exc:
            c.setdefault("publishIssues", {})[p["id"]] = str(exc)
            log(s, "@" + p["account"] + " · 自动排期已暂停 · " + str(exc), "error", c["id"])
    accounts.project(s)


def receipt(s, c, data, p=None):
    """Manual confirmations are always scoped. Moving the file happens only once."""
    p = p or accounts.selected(s, data)
    post = accounts.post(c, p)
    if c["state"] in ("receipt", "archiving", "published") and (
            (post and post["status"] == "published") or (data.get("confirmArchive") and c["state"] == "receipt")):
        if data.get("confirmed") and c["state"] == "receipt":
            c["confirmed"] = True
            touch(c)
        return
    required(c["state"] in MEDIA_STATES and c["version"] == data.get("version"), "成片状态有变化")
    required(c["filename"] == number_name(c), "成片记录与文件名不符")
    required(s["jobs"].get(accounts.slot(s, p["id"]), {}).get("card") != c["id"], "抖音正在核实作品")
    if post:
        required(post["status"] not in ("uploading", "submitting", "queued"), "请先取消尚未提交的抖音任务")
        required(post["status"] not in SUBMITTED or post["when"] <= now(), "定时作品尚未到发布时间")
    if not post or post["status"] in ("error", "cancelled"):
        c.setdefault("posts", {})[p["id"]] = accounts.manual_post(c, p)
    else:
        post.update(status="published", verified=now(), evidence="manual", error="", nextCheck=0)
    c.get("publishIssues", {}).pop(p["id"], None)
    if c["state"] == "ready":
        c.update(state="receipt", confirmed=bool(data.get("confirmed")))
    if p.get("blockingCard") == c["id"]:
        p.update(blocked=False, blockingCard="", error="")
    accounts.project(s)
    touch(c)
    log(s, (p["alias"] or p["account"] or "本地") + " · " + c["filename"] + " 已收到发布回执", cid=c["id"])


def settings(s, req):
    p = s["publishing"]
    n = node(s, "douyin")
    required(req["version"] == p["version"], "账号或规则有变化，请重新打开")
    mode, slots = req["mode"], req["slots"]
    required(mode in MODES, "发布方式无效")
    required(isinstance(slots, list) and 0 < len(slots) <= 12 and
             all(isinstance(t, str) and re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", t) for t in slots)
             and len(set(slots)) == len(slots), "请填写不重复的每日时段")
    auto = req["auto"]
    required(type(auto) is bool, "自动发布开关无效")
    if auto:
        required(p["connected"] and req.get("account") == p["account"] and req.get("confirmed") is True,
                 "请核对新片的发布账号和自动发布规则")
        required(route(s), "抖音节点未接通")
    elif p["auto"]:
        for c in s["cards"]:
            if status(c) == "queued" and c["post"]["automatic"]:
                c["post"].update(status="cancelled", error="")
                touch(c)
    title, caption = validate_copy(req["title"], req["caption"])
    required("{标题}" in title or "{编号}" in title, "标题模板需包含 {标题} 或 {编号}")
    p.update(mode=mode, slots=sorted(slots), title=title, caption=caption, version=p["version"]+1,
             auto=auto, alias=accounts.checked_alias(req, p["alias"]))
    accounts.project(s)
    s["graphRev"] += 1
    log(s, "抖音 · 已开启新片自动发布" if auto else "抖音 · 逐片确认")


def operate(s, req):
    action = req["action"]
    p = accounts.selected(s, req)
    if action == "dyAdd":
        accounts.add(s, req)
        if req.get("login") is True:
            return operate(s, {"action": "dyLogin", "accountId": s["accountId"]})
        return
    if action == "dySelect":
        return accounts.switch(s, req["target"])
    if action in ("dyRemove", "dyDisconnect"):
        return accounts.disconnect(s, p, req, action == "dyRemove", ACTIVE)
    n = node(s, "douyin")
    if action == "dySettings":
        return settings(s, req)
    if action == "dyQueue":
        required(req.get("account") == p["account"] and req.get("confirmed") is True, "请确认投递到当前抖音号")
        items = req["items"]
        required(isinstance(items, list) and 1 <= len(items) <= 30, "请选择 1～30 部作品")
        for item in items:
            c = card(s, item["id"])
            required(c["version"] == item["version"] and item["hash"] == c.get("hash"), "成片有变化，请重新选择")
            queue(s, c, item)
            c.pop("publishIssue", None)
        return
    if action in ("dyLogin", "dyAccount", "dyManage"):
        kind = {"dyLogin": "login", "dyAccount": "account", "dyManage": "manage"}[action]
        required(kind == "login" or p["account"], "尚未绑定抖音")
        assign(s, n, kind, accountId=p["id"], profile=p["profile"])
        return
    c = card(s, req["id"])
    required(c["version"] == req["version"] and c["state"] in MEDIA_STATES and c.get("post"), "投稿状态已变化")
    post = c["post"]
    required(s["jobs"].get("douyin", {}).get("card") != c["id"], "该作品正在处理")
    if action == "dyLookup":
        required(p["connected"] and p["account"] == post["account"], "请连接原抖音号")
        required(status(c) in SUBMITTED, "尚未提交到抖音")
        assign(s, n, "lookup", accountId=p["id"], profile=p["profile"], plan=post["id"])["card"] = c["id"]
        return
    if action == "dyCancel":
        required(status(c) == "queued", "已提交的作品请在抖音作品管理处理")
    elif action == "dyRelease":
        required(status(c) in (*SUBMITTED, "rejected") and req.get("notPosted") is True and req.get("account") == post["account"],
                 "请先在抖音作品管理核实已取消或投稿未成功")
    else:
        raise Issue("无效的发布操作")
    post.update(status="cancelled", error="", nextCheck=0)
    touch(c)
    log(s, "《" + post["title"] + "》" + ("已取消排期" if action == "dyCancel" else "已人工核实未发布"), cid=c["id"])


def check_time(post, at):
    if post["mode"] == "local":
        required(post["when"] <= at <= post["when"] + LOCAL_GRACE, "已错过本机定时，请重新排期")
    if post["mode"] == "native":
        required(post["when"] > at+NATIVE_LEAD, "距发布时间不足 2 小时，请重新排期")
        required(post["when"] <= at+14*DAY, "抖音定时尚未进入 14 天窗口")


def waiting(s):
    for p in accounts.active(s):
        if not p["connected"] or accounts.slot(s, p["id"]) in s["jobs"]:
            continue
        for c in s["cards"]:
            post = accounts.post(c, p)
            if (c["state"] in MEDIA_STATES and post and post["status"] in ACTIVE and
                    post["account"] == p["account"]):
                yield p, c, post


def dispatch(s):
    """One independent browser per account. A stalled login must not consume another account's slot."""
    n = node(s, "douyin")
    if s["paused"] or not n["enabled"]:
        return
    instant = now()
    plans = list(waiting(s))
    if route(s):
        for p, c, post in sorted(plans, key=lambda x: (x[2]["mode"] != "local", x[2]["start"], x[1]["order"])):
            if p["blocked"] or post["status"] != "queued" or post["start"] > instant or c.get("fileIssue"):
                continue
            try:
                check_time(post, instant)
            except Issue as exc:
                post.update(status="error", error=str(exc))
                touch(c)
                log(s, post["title"] + " · " + str(exc), "error", c["id"])
                continue
            job = assign(s, n, "posting", slot=accounts.slot(s, p["id"]), accountId=p["id"], profile=p["profile"])
            job.update(card=c["id"], plan=post["id"])
            post.update(status="uploading", error="")
            touch(c)
            return job
    for p, c, post in sorted(plans, key=lambda x: x[2]["nextCheck"]):
        if post["status"] in SUBMITTED and 0 < post["nextCheck"] <= instant:
            job = assign(s, n, "lookup", slot=accounts.slot(s, p["id"]), accountId=p["id"], profile=p["profile"])
            job.update(card=c["id"], plan=post["id"])
            return job


def dispatch_all(s):
    # Never open an unbounded number of browsers at once, even after a long shutdown.
    count = sum(t["kind"] in ("posting", "lookup") for t in s["jobs"].values())
    for _ in range(max(0, 3 - count)):
        if not dispatch(s):
            break


def wake_after(s):
    if not any(c["state"] in ("ready", "receipt") or
               any(q["status"] in ACTIVE for q in c.get("posts", {}).values()) for c in s["cards"]):
        return None
    delay = 12
    if not s["paused"] and node(s, "douyin")["enabled"] and sum(
            t["kind"] in ("posting", "lookup") for t in s["jobs"].values()) < 3:
        for p, c, post in waiting(s):
            if post["status"] == "queued" and not p["blocked"] and not c.get("fileIssue") and route(s):
                delay = min(delay, max(.05, (post["start"] - now()) / 1000))
            if post["status"] in SUBMITTED and post["nextCheck"]:
                delay = min(delay, max(.05, (post["nextCheck"] - now()) / 1000))
    return delay


def checkpoint(s, c, job, stage):
    """Commit intent in SQLite BEFORE the irreversible click; never guess on interruption."""
    p = accounts.owner(s, job)
    post = accounts.post(c, p)
    required(c["state"] in MEDIA_STATES and job["kind"] == "posting" and post and job["plan"] == post["id"]
             and post["status"] == "uploading" and not c.get("fileIssue"), "原片或计划有变化")
    required(p["connected"] and p["account"] == post["account"], "抖音号已变化")
    required(not s["paused"] and route(s) and not p["blocked"], "发布连接已暂停")
    required(not post["automatic"] or p["auto"], "新片自动发布已关闭")
    check_time(post, now())
    if stage == "commit":
        required(job.get("uploadAllowed"), "上传尚未确认")
        job["phase"] = "正在提交"
        post.update(status="submitting", attempt=now())
        touch(c)
    else:
        required(stage == "upload" and not job.get("uploadAllowed"), "上传阶段有变化")
        job.update(uploadAllowed=True, phase="上传高清成片")


def next_check(post):
    post["checks"] += 1
    if post["mode"] == "native" and post["when"] > now() and (
            post["status"] == "scheduled" or post["checks"] >= 4):
        # Some accounts keep showing an early review state. Preserve a post-release check.
        post["checks"] = min(post["checks"], 4)
        post["nextCheck"] = post["when"] + MINUTE
        return
    delay = (1, 2, 4, 8, 15, 30)[min(post["checks"]-1, 5)]
    if post["checks"] >= 24:
        post.update(nextCheck=0, status="uncertain", error="尚未取得发布回执，请在作品管理核实")
    else:
        post["nextCheck"] = now() + delay * MINUTE
        if post["status"] == "scheduled":
            post["nextCheck"] = max(post["nextCheck"], post["when"] + MINUTE)


def interrupted(s, job, message, *, auth=False):
    p = accounts.owner(s, job)
    s["jobs"].pop(accounts.slot(s, p["id"]), None)
    if auth or job["kind"] in ("account", "login"):
        p.update(connected=False, error=message, version=p["version"]+1)
    if job.get("card"):
        c = card(s, job["card"])
        post = accounts.post(c, p)
        if job["kind"] == "posting":
            # A changed site or an uncertain click must not create an entire batch of drafts.
            if job.get("uploadAllowed") and not auth:
                p.update(blocked=True, blockingCard=c["id"])
            if post["status"] == "submitting":
                post["status"] = "uncertain"
                message = "提交结果待核实，未重复投稿 · " + message
            elif auth:
                post["status"] = "queued"
            else:
                post["status"] = "error"
        post["error"] = message
        if post["status"] in SUBMITTED:
            next_check(post)
        touch(c)
    p.update(error=message, failed=job["kind"])
    if "已添加" in message and not p["account"]:
        p.update(profile=ident())
    accounts.project(s)
    log(s, (p["alias"] or p["account"] or "抖音") + " · " + message, "error", job.get("card"))


def complete(s, c, job, result):
    p = accounts.owner(s, job)
    key = accounts.slot(s, p["id"])
    kind = job["kind"]
    if kind != "manage":
        account = field(result.get("account"), "抖音号", 80)
        required(kind == "login" or p["account"] == account, "抖音账号不一致")
        p = accounts.bind(s, p, account)
    if kind in ("account", "login", "manage"):
        log(s, "抖音 · " + ("已关闭作品管理" if kind == "manage" else "账号连接正常"))
    else:
        post = accounts.post(c, p)
        required(c["state"] in MEDIA_STATES and post and post["account"] == account and
                 post["id"] == job["plan"], "作品或账号已变化")
        required(kind != "posting" or post["status"] == "submitting", "缺少投稿确认记录")
        new = result["status"]
        required(new in (*SUBMITTED, "published", "rejected"), "抖音回执状态无效")
        video_id = result.get("videoId", "")
        if video_id:
            required(re.fullmatch(r"\d{8,25}", video_id) and post.get("videoId", video_id) == video_id,
                     "作品编号不一致")
            post["videoId"] = video_id
        if new == "published":
            required(result.get("matched") is True, "没有找到匹配的抖音作品")
            required(not post["when"] or post["when"] <= now(), "尚未到计划发布时间")
        if new == "scheduled":
            required(post["mode"] == "native" and result.get("scheduledAt") == post["when"],
                     "抖音排期与计划不符，请核实")
        post.update(status=new, checked=now(), error="", nextCheck=0)
        observation = result.get("observation")
        if observation and new == "submitted":
            required(all(type(observation.get(k)) is int for k in ("stamp", "seen")), "作品时间记录无效")
            post["observation"] = {"stamp": observation["stamp"], "seen": observation["seen"]}
        else:
            post.pop("observation", None)
        if p.get("blockingCard") == c["id"] and new in ("scheduled", "published", "review"):
            p.update(blocked=False, blockingCard="")
        if kind == "posting" and new == "uncertain":
            p.update(blocked=True, blockingCard=c["id"], error="抖音尚未确认本次排期，请先核实作品")
        if new == "published":
            post.update(verified=now(), evidence="douyin")
            if c["state"] == "ready":
                c.update(state="receipt", at="douyin", target="", confirmed=False)
        elif new == "rejected":
            post["error"] = "抖音未通过审核，请在作品管理核实"
        else:
            if new == "uncertain":
                post["error"] = "未找到唯一匹配的作品，等待核实"
            next_check(post)
        label = dict(published="已核实发布", scheduled="平台已定时", submitted="已提交", review="审核中",
                     rejected="未通过审核", uncertain="待核实")[post["status"]]
        touch(c)
        log(s, "@" + p["account"] + " · 《" + post["title"] + "》" + label, "error" if post["error"] else "ok", c["id"])
    if not p["blocked"]:
        p.update(error="", failed="")
    s["jobs"].pop(key)
    accounts.project(s)
