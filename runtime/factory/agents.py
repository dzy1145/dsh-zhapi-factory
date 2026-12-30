"""Local DSH conversation ledger. The host owns the provider connection."""
from __future__ import annotations

import json
import os
import queue
import re
import subprocess
import sys
import threading
import time
from pathlib import Path
from uuid import uuid4

ROOT = Path(os.environ["ZHAPI_ROOT"])
CODE = Path(__file__).resolve().parents[1]
FLAGS = getattr(subprocess, "CREATE_NO_WINDOW", 0) | getattr(subprocess, "BELOW_NORMAL_PRIORITY_CLASS", 0)
MODELS = {"dsh": ["自动"]}
DEFAULT_MODEL = ""
BIN = {}
PENDING = {}
LOCK = threading.Lock()


class Issue(ValueError):
    """A short message suitable for showing in the control room."""


def packed(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def clean_error(value):
    msg = str(value).strip().replace("\x00", "")
    msg = re.sub(r"(?i)(bearer\s+|(?:token|api[_-]?key|authorization|password)\s*[:=]\s*)\S+", r"\1***", msg)
    msg = re.sub(r"[\w.+%-]+@[\w.-]+|\b(?:sk-|AIza)[\w-]{12,}", "***", msg)
    return msg[:450] or "会话意外中断"


def executable(name):
    if name not in BIN or not Path(BIN[name]).is_file():
        raise Issue("缺少运行组件 " + name)
    return BIN[name]


def child_env():
    return {k: v for k, v in os.environ.items() if not k.startswith("ZHAPI_")}


def emit(**msg):
    with LOCK:
        sys.stdout.write(packed(msg) + "\n")
        sys.stdout.flush()


def respond(value):
    reply = PENDING.get(value.get("ticket"))
    if reply:
        reply.put(value)


def ask(node, prompt, schema=None, *, on_id=lambda _: None, progress=lambda _: None, stop=None, produce=False):
    from .media import inside
    sid = node.get("session") or uuid4().hex
    if not re.fullmatch("[a-f0-9]{32}", sid):
        raise Issue("会话编号无效")
    on_id(sid)
    progress("DSH · " + ("编排镜头" if produce else "等待模型"))
    path = inside(ROOT, "会话", sid + ".jsonl")
    if schema:
        prompt += "\n仅返回一个有效 JSON 对象，不加代码围栏或解释。遵守这份 JSON Schema：\n" + packed(schema)
    def record(role, text):
        with path.open("a", encoding="utf-8") as stream:
            stream.write(packed(dict(at=int(time.time()*1000), node=node["name"], model=node["model"],
                                     role=role, content=text)) + "\n")
    record("user", prompt)
    ticket = uuid4().hex
    inbox = PENDING[ticket] = queue.Queue()
    emit(kind="model", ticket=ticket, model=node["model"], prompt=prompt)
    limit = time.monotonic() + 492
    try:
        while time.monotonic() < limit:
            if stop and stop.is_set():
                raise Issue("已停止本轮会话")
            try:
                result = inbox.get(timeout=.25)
            except queue.Empty:
                continue
            if result.get("error"):
                raise Issue(result["error"])
            answer = result["text"]
            record("assistant", answer)
            return decode_structured(answer) if schema else answer
        raise Issue("DSH 模型等待超时")
    finally:
        PENDING.pop(ticket, None)
        emit(kind="cancel", ticket=ticket)


def decode_structured(text):
    if isinstance(text, dict):
        return text
    raw = re.sub(r"^\s*\x60{3}(?:json)?\s*|\s*\x60{3}\s*$", "", str(text), flags=re.I)
    try:
        data = json.loads(raw)
    except (ValueError, TypeError) as exc:
        raise Issue("会话没有返回完整的结构化结果") from exc
    if not isinstance(data, dict):
        raise Issue("返回结构不符合格式")
    return data


class Pipe:
    """Read newline-delimited protocol messages without waiting on a full stderr pipe."""

    def __init__(self, cmd, cwd, timeout, stop):
        self.deadline = time.monotonic() + timeout
        self.stop = stop
        self.lines = queue.Queue()
        self.err = b""
        self.proc = subprocess.Popen(cmd, cwd=cwd, env=child_env(), creationflags=FLAGS,
                                     stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)

        def forward():
            try:
                for line in self.proc.stdout:
                    self.lines.put(line)
            finally:
                self.lines.put(None)

        def drain():
            for line in self.proc.stderr:
                self.err = (self.err + line)[-2000:]

        self.readers = [threading.Thread(target=fn, daemon=True) for fn in (forward, drain)]
        for thread in self.readers:
            thread.start()

    def send(self, message):
        self.proc.stdin.write((packed(message) + "\n").encode())
        self.proc.stdin.flush()

    def receive(self, limit=None):
        while True:
            if self.stop and self.stop.is_set():
                raise Issue("已停止本次任务，工件保留")
            if time.monotonic() >= min(self.deadline, limit or self.deadline):
                raise Issue("会话超时，未自动重发")
            try:
                raw = self.lines.get(timeout=0.35)
            except queue.Empty:
                continue
            if raw is None:
                if self.proc.wait(10):
                    raise Issue("会话进程退出 · " + clean_error(self.err.decode("utf-8", "replace")[-360:]))
                return None
            if raw.strip():
                try:
                    return json.loads(raw.decode("utf-8-sig"))
                except ValueError:
                    raise Issue("无法解析本地会话事件") from None

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        try:
            self.proc.stdin.close()
        except OSError:
            pass
        try:
            self.proc.wait(3)
        except subprocess.TimeoutExpired:
            self.proc.terminate()
            self.proc.wait(10)
        for thread in self.readers:
            thread.join(1)
        self.proc.stdout.close()
        self.proc.stderr.close()
