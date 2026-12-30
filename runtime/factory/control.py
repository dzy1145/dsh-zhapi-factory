"""Validated user actions. Frontend IDs are references, never raw shell parameters."""
from __future__ import annotations

from .graph import (PROMPTS, add_stories, assign, card, card_action, configure, connect,
                    field, idle, integer, log, make_node, node, position, required, valid_story, connected)
from .agents import Issue
from . import accounts, publishing
from .writing import learning_material


def update_graph(state, req):
    action = req["action"]
    if action == "settings":
        if "paused" in req:
            required(isinstance(req["paused"], bool), "暂停状态无效")
            state["paused"] = req["paused"]
            log(state, "已暂停派单" if state["paused"] else "已恢复派单")
        if "limit" in req:
            state["limit"] = integer(req["limit"], 1, 16, "并行上限")
        if "nextNumber" in req:
            lower = max([0] + [c.get("number", 0) for c in state["cards"]]) + 1
            state["nextNumber"] = integer(req["nextNumber"], lower, 9999999, "下一编号")
        return
    required(req.get("graphRev") == state["graphRev"], "生产线有更新，请重新操作")
    if action == "move":
        for item in req["positions"]:
            position(node(state, item["id"]), item)
    elif action == "add":
        role = req["role"]
        required(role in PROMPTS, "节点类型无效")
        provider = req["provider"]
        required(provider == "dsh", "会话类型无效")
        required(len(state["nodes"]) < 100, "已达节点上限")
        n = make_node(role, field(req["name"], "名称", 22), 0, 0, provider)
        configure(state, n, req)
        position(n, req)
        if "review" not in req:
            n["review"] = role != "producer"
        n["initialized"] = False
        state["nodes"].append(n)
        source, dest = req.get("input"), req.get("output")
        if source and dest and req.get("insert"):
            old = connected(state, source, dest)
            if old:
                state["edges"].remove(old)
        if source:
            connect(state, source, n["id"])
        if dest:
            connect(state, n["id"], dest)
        assign(state, n, "init")
    elif action == "configure":
        n = node(state, req["id"])
        if n["id"] in state["jobs"]:
            required(set(req["values"]) <= {"enabled"}, "任务进行中，只能暂停后续任务")
        configure(state, n, req["values"])
        log(state, n["name"] + " · 参数已保存")
    elif action == "remove":
        n = node(state, req["id"])
        nid = n["id"]
        required(n["role"] in PROMPTS, "固定节点可暂停或断开")
        required(nid not in state["jobs"], "请等本轮完成")
        required(not any(nid in [c.get("at"), c.get("target"), c.get("failedNode")]
                         and c["state"] not in ("history", "published", "ready") for c in state["cards"]),
                 "仍有卡片依赖该节点，可以先暂停")
        state["nodes"].remove(n)
        state["edges"] = [e for e in state["edges"] if nid not in (e["source"], e["target"])]
        state.setdefault("removed", []).append(n)
        log(state, n["name"] + " 已移出生产线，原会话保留")
    elif action == "recover":
        n = next((x for x in state.get("removed", []) if x["id"] == req["id"]), None)
        required(n, "找不到已移出的节点")
        required(not any(x["name"] == n["name"] for x in state["nodes"]), "同名节点已存在")
        state["removed"].remove(n)
        state["nodes"].append(n)
        position(n, req)
        log(state, n["name"] + " 已恢复")
    elif action in ("connect", "cut", "toggleEdge"):
        src, dst = req["source"], req["target"]
        if action == "connect":
            connect(state, src, dst)
        else:
            edge = connected(state, src, dst)
            required(edge, "连线不存在")
            if action == "cut":
                state["edges"].remove(edge)
            else:
                edge["enabled"] = not edge["enabled"]
        log(state, node(state, src)["name"] + " → " + node(state, dst)["name"] +
            {"connect": " 已连接", "cut": " 已断开", "toggleEdge": " 已切换"}[action])
    else:
        raise Issue("生产线操作无效")
    state["graphRev"] += 1


def operate(state, req):
    action = req["action"]
    if action in publishing.ACTIONS:
        publishing.operate(state, req)
    elif action == "unblock":
        n = node(state, req["id"])
        required(n.get("blocked") and n["id"] not in state["jobs"], "节点状态已变化")
        n.update(blocked=False, error="", failed="")
        if n["role"] == "douyin":
            accounts.selected(state, req).update(blocked=False, error="", failed="", blockingCard="")
            n.pop("blockingCard", None)
        log(state, n["name"] + " · 已恢复接单")
    elif action in ("settings", "move", "add", "configure", "remove", "recover", "connect", "cut", "toggleEdge"):
        update_graph(state, req)
    elif action == "import":
        source = node(state, req["id"])
        required(source["role"] in ("writer", "desk"), "请选择编剧或审阅台")
        add_stories(state, source, [valid_story(req["story"])], manual=True)
    elif action in ("generate", "initialize", "learnNow", "resetLearning", "rewrite"):
        n = node(state, req["id"])
        required(n["id"] not in state["jobs"], "会话正忙")
        required(n["role"] in PROMPTS, "需要会话节点")
        if action == "initialize":
            required(not n["initialized"], "会话已初始化")
            assign(state, n, "init")
        elif action == "resetLearning":
            n.update(guidance="", signature="", learn=False)
            state["graphRev"] += 1
            log(state, n["name"] + " 已停用偏好")
        else:
            required(idle(state, n), "请先启用该节点")
            if action == "learnNow":
                required(n["learn"] and learning_material(n, state["cards"])[0], "请开启迭代并选择喜欢的剧本")
                assign(state, n, "learning")
            elif action == "rewrite":
                c = card(state, req["card"])
                required(n["role"] in ("writer", "editor"), "需要编剧或改稿节点")
                required(c["state"] == "review" and c["version"] == req["version"], "卡片已变化")
                assign(state, n, "editing", c, manual=True, note=field(req.get("note", ""), "改稿意见", 1500, 0))
            else:
                required(n["role"] == "writer", "需要编剧节点")
                count = integer(req.get("count", n["count"]), 1, 10, "批量")
                topic = field(req.get("topic", ""), "创作方向", 1600, 0)
                assign(state, n, "writing", count=count, topic=topic)
    elif action == "bulk":
        choices = req["items"]
        required(0 < len(choices) <= 100 and req["what"] in ("approve", "reject", "restore"), "批量操作无效")
        for item in choices:
            card_action(state, {"id": item["id"], "version": item["version"], "action": req["what"]})
    elif action == "published":
        c = next((item for item in state["cards"] if item.get("filename") == req["filename"]
                  and item["state"] != "history"), None)
        required(c and c.get("hash") and req.get("sha256", "").lower() == c["hash"], "没有匹配的文件与 SHA-256")
        options = accounts.active(state)
        if req.get("account"):
            options = [p for p in options if p["account"] == req["account"]]
        required(len(options) == 1, "请用 --account 指定已添加的抖音号")
        publishing.receipt(state, c, {"version": c["version"]}, p=options[0])
    else:
        card_action(state, req)
