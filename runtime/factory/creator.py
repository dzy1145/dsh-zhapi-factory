"""Bridge to a dedicated local Edge profile. Browser login data never enters the queue."""
from __future__ import annotations

import re

from .agents import Issue, Pipe, CODE, executable
from .graph import required
from .media import ARCHIVE, OUTPUT, digest, inside, number_name


class LoginNeeded(Issue):
    pass


def source_file(media, c):
    name = number_name(c)
    required(c["state"] in ("ready", "published", "receipt") and c["filename"] == name and c["hash"] == c["post"]["fileHash"],
             "文件与投稿单不匹配")
    file = inside(media.root, ARCHIVE if c["state"] == "published" or c.get("relocated") else OUTPUT, name)
    required(file.is_file() and file.stat().st_size == c["size"] and digest(file) == c["hash"],
             "待发布原片已变化，已停止投稿")
    return file


def execute(media, config, task, item, *, stop, progress, checkpoint):
    profile = config["profile"]
    required(re.fullmatch("[0-9a-f]{16}", profile), "抖音浏览器目录无效")
    directory = inside(media.root, ".factory", "douyin", profile)
    directory.mkdir(exist_ok=True, parents=True)
    mode = task["kind"]
    command = dict(mode=mode, directory=str(directory), account=config["account"])
    if item:
        post = item["post"]
        command["post"] = {k: post.get(k) for k in ("title", "caption", "mode", "when", "videoId",
                                                     "attempt", "observation")}
        if mode == "posting":
            progress("核对成片与编号")
            command["file"] = str(source_file(media, item))
    web = CODE / "creator"
    cmd = [executable("node"), str(web / "creator.mjs")]
    with Pipe(cmd, web, 1820 if mode in ("posting", "manage") else 640 if mode == "login" else 150, stop) as proc:
        proc.send(command)
        while True:
            event = proc.receive()
            required(isinstance(event, dict), "抖音窗口意外关闭，未重试")
            kind = event.get("event")
            if kind == "phase":
                progress(event["phase"][:60])
            elif kind == "gate":
                required(mode == "posting" and event["stage"] in ("upload", "commit"), "投稿阶段无效")
                if stop.is_set():
                    raise Issue("投稿已停止")
                source_file(media, item)
                checkpoint(event["stage"])
                proc.send(dict(allow=event["stage"]))
            elif kind == "done":
                return event["result"]
            elif kind == "error":
                raise (LoginNeeded if event.get("auth") else Issue)(event["message"][:160])
            else:
                raise Issue("抖音发布组件返回了未知状态")
