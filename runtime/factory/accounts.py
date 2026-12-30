"""Per-creator settings and receipts. The active tab is never the owner of a background job."""
from __future__ import annotations

from .graph import ident, log, node, now, required
from .writing import field


def blank(alias=""):
    return dict(id=ident(), alias=alias, account="", connected=False, verified=0, profile=ident(), version=1,
                auto=False, mode="native", slots=["19:30"], caption="{标题}  #扎啤小镇 #原创动画",
                title="第{编号}集 {标题}", error="", blocked=False)


def active(s):
    return [x for x in s["accounts"].values() if not x.get("removed")]


def slot(s, key):
    return "douyin" if s["accountId"] == key else "douyin/" + key


def owner(s, job):
    p = s["accounts"].get(job.get("accountId"))
    required(p and not p.get("removed") and job.get("profile") == p["profile"], "任务所属抖音账号已变化")
    return p


def post(c, p):
    return c.get("posts", {}).get(p["id"])


def project(s):
    """Derived fields for older clients and the selected tab. Never written to SQLite."""
    p = s["publishing"] = s["accounts"][s["accountId"]]
    s["jobs"] = {(slot(s, job["accountId"]) if job["node"] == "douyin" else key): job
                 for key, job in s["jobs"].items()}
    n = node(s, "douyin")
    n.update(review=not p["auto"], blocked=p["blocked"], error=p["error"], failed=p.get("failed", ""))
    n.pop("blockingCard", None)
    for c in s["cards"]:
        c.pop("post", None)
        c.pop("publishIssue", None)
        if entry := post(c, p):
            c["post"] = entry
        if issue := c.get("publishIssues", {}).get(p["id"]):
            c["publishIssue"] = issue


def snapshot(s):
    out = s.copy()
    out.pop("publishing", None)
    out["cards"] = [{k: v for k, v in c.items() if k not in ("post", "publishIssue")} for c in s["cards"]]
    return out


def manual_post(c, p):
    instant = c.get("publishedAt") or now()
    return dict(id=ident(), account=p["account"], title=c["story"]["title"], caption="", mode="now",
                when=0, start=instant, created=instant, status="published", error="", checks=0,
                nextCheck=0, automatic=False, fileHash=c.get("hash", ""), verified=instant, evidence="manual")


def install(s):
    if "accounts" not in s:
        n = node(s, "douyin")
        old = s.get("publishing", {})
        p = blank() | old
        p.update(auto=not n["review"], blocked=n.get("blocked", False),
                 blockingCard=n.get("blockingCard", ""), failed=n.get("failed", ""),
                 error=old.get("error") or n.get("error", ""))
        s.update(accountId=p["id"], accounts={p["id"]: p})
        for c in s["cards"]:
            if q := c.get("post"):
                target = p
                # A legacy disconnection may have left receipts belonging to a different handle.
                if q.get("account") and q["account"] != p["account"]:
                    target = next((a for a in s["accounts"].values() if a["account"] == q["account"]), None)
                    if not target:
                        target = blank() | dict(account=q["account"], removed=True)
                        s["accounts"][target["id"]] = target
                c["posts"] = {target["id"]: q}
            if c["state"] in ("receipt", "archiving", "published") and not post(c, p) and not q:
                c["posts"] = {p["id"]: manual_post(c, p)}
            if c.get("publishIssue"):
                c["publishIssues"] = {p["id"]: c["publishIssue"]}
        if job := s["jobs"].get("douyin"):
            job.update(accountId=p["id"], profile=p["profile"])
    project(s)


def selected(s, req):
    p = s["publishing"]
    required(req.get("accountId", p["id"] if not s.get("multipleAccounts") else None) == p["id"],
             "发布账号已切换，请重新打开")
    return p


def checked_alias(req, default=""):
    value = req.get("alias", default)
    if value == "":
        return ""
    text = field(value, "账号备注", 24)
    required(text.isprintable(), "账号备注不能换行")
    return text


def switch(s, key):
    target = s["accounts"].get(key)
    required(target and not target.get("removed"), "账号已移除")
    s.update(accountId=key, graphRev=s["graphRev"]+1)
    project(s)


def add(s, req):
    p = blank(checked_alias(req))
    s["accounts"][p["id"]] = p
    s["multipleAccounts"] = True
    switch(s, p["id"])
    log(s, "抖音 · 已添加账号")


def disconnect(s, p, req, remove, busy_states):
    required(req["version"] == p["version"] and s["jobs"].get("douyin", {}).get("accountId") != p["id"],
             "账号有变化或正在使用")
    required(not any((post(c, p) or {}).get("status") in busy_states for c in s["cards"]),
             "还有发布计划，先取消排队或核实已提交的作品")
    required(not remove or req.get("confirmed") is True, "请确认删除账号")
    # Retire the browser directory. Never sign the user out of any other app or recycle login data.
    p.update(connected=False, verified=0, error="", profile=ident(), version=p["version"]+1,
             blocked=False, blockingCard="", failed="", auto=False)
    if remove:
        s["multipleAccounts"] = True
        p["removed"] = True
        if not p["account"] and not any(post(c, p) for c in s["cards"]):
            del s["accounts"][p["id"]]
        if not active(s):
            new = blank()
            s["accounts"][new["id"]] = new
        switch(s, active(s)[0]["id"])
    else:
        s["graphRev"] += 1
        project(s)
    log(s, "抖音 · 已删除账号" if remove else "抖音 · 已断开账号")


def bind(s, p, handle):
    """Only a matching verified login can recover the history of a removed account."""
    required(not p["account"] or p["account"] == handle, "请使用原抖音号")
    other = next((a for a in s["accounts"].values() if a["id"] != p["id"] and
                  a["account"].casefold() == handle.casefold()), None)
    if other:
        required(other.get("removed"), "该抖音号已添加，请切换到原账号")
        required(not any(post(c, p) for c in s["cards"]), "当前账号已有本地记录，请另建账号连接")
        del s["accounts"][p["id"]]
        if s["accountId"] == p["id"]:
            s["accountId"] = other["id"]
        other.update(profile=p["profile"], alias=p["alias"] or other["alias"], removed=False, auto=False)
        p = other
        log(s, "抖音 · 已恢复原账号记录")
    if not p["connected"] or not p["account"]:
        p["version"] += 1
    p.update(account=handle, connected=True, verified=now())
    for c in s["cards"]:
        if (q := post(c, p)) and not q["account"] and q.get("evidence") == "manual":
            q["account"] = handle
    return p
