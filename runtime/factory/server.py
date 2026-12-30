"""HTTP boundary for the local-only control room."""
from __future__ import annotations

import contextlib
import hmac
import json
import os
import re
import secrets
import shutil
import subprocess
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from . import agents
from .agents import CODE, FLAGS, MODELS, Issue, clean_error, executable, packed
from .engine import Factory
from .graph import EFFORTS, PROMPTS, ROLES, SUCCESSORS, card, required
from .media import ARCHIVE, OUTPUT, inside

HOST, PORT = "127.0.0.1", 0
WEB = CODE / "web"
STATIC = {"app.js": "text/javascript", "app.css": "text/css", "icon.svg": "image/svg+xml"}
MAX_REQ = 192 * 1024


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = False

    def __init__(self, port=PORT, engine=None):
        super().__init__((HOST, port), Handler)
        self.origin = f"http://{HOST}:{self.server_port}"
        self.token = secrets.token_urlsafe(32)
        self.thumb_lock = threading.Semaphore(2)
        self.engine = engine or Factory()

    def picture(self, item, path):
        root = self.engine.media.root
        folder = inside(root, ".factory", "posters")
        folder.mkdir(exist_ok=True)
        key = item["id"] + "-" + str(path.stat().st_size)
        file = inside(folder, key + ".jpg")
        if file.is_file():
            return file.read_bytes()
        with self.thumb_lock:
            result = subprocess.run([executable("ffmpeg"), "-v", "error", "-nostdin", "-threads", "2",
                                     "-ss", str(min(6, item.get("seconds", 24) / 5)), "-i", str(path),
                                     "-vf", "scale=288:-2", "-frames:v", "1", "-q:v", "4",
                                     "-f", "image2pipe", "-vcodec", "mjpeg", "-"],
                                    capture_output=True, creationflags=FLAGS, timeout=20)
            if result.returncode or not result.stdout.startswith(b"\xff\xd8"):
                raise Issue("无法读取封面")
            with contextlib.suppress(FileExistsError):
                with file.open("xb") as out:
                    out.write(result.stdout)
            return result.stdout


class Handler(BaseHTTPRequestHandler):
    server: Server
    server_version = "Zhapi"
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        pass

    def headers_for(self, status, mime, size, headers=None):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(size))
        self.send_header("Content-Security-Policy", "default-src 'self'; base-uri 'none'; object-src 'none'; "
                         "style-src 'self' 'unsafe-inline'; frame-ancestors 'self'; img-src 'self' data:; form-action 'self'")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.close_connection = True

    def reply(self, value, status=200, mime="application/json; charset=utf-8"):
        data = value if isinstance(value, bytes) else packed(value).encode()
        self.headers_for(status, mime, len(data))
        if self.command != "HEAD":
            self.wfile.write(data)

    def check(self, api=False):
        origin = self.server.origin
        if (not hmac.compare_digest(self.headers.get("X-Zhapi-Host", ""), self.server.guard)
                or self.headers.get("Host") != origin[7:] or self.headers.get("Origin", origin) != origin
                or self.headers.get("Sec-Fetch-Site", "none") not in ("none", "same-origin")
                or api and not hmac.compare_digest(self.headers.get("X-Factory", ""), self.server.token)):
            self.reply({"error": "请重新打开扎啤工厂"}, 403)
            return False
        return True

    def stream(self, path):
        with path.open("rb") as stream:
            size = os.fstat(stream.fileno()).st_size
            byte_range = self.headers.get("Range")
            headers = {"Accept-Ranges": "bytes"}
            first, last = 0, size-1
            if byte_range:
                found = re.fullmatch(r"bytes=(\d*)-(\d*)", byte_range)
                if found and any(found.groups()):
                    if found[1]:
                        first = int(found[1])
                        if found[2]:
                            last = min(last, int(found[2]))
                    else:
                        first = max(size - int(found[2]), 0)
                else:
                    first = size
                if first > last:
                    self.headers_for(416, "video/mp4", 0, {"Content-Range": f"bytes */{size}"})
                    return
                headers["Content-Range"] = f"bytes {first}-{last}/{size}"
            left = last - first + 1
            self.headers_for(206 if byte_range else 200, "video/mp4", left, headers)
            if self.command == "HEAD":
                return
            stream.seek(first)
            while left:
                block = stream.read(min(256 * 1024, left))
                if not block:
                    break
                self.wfile.write(block)
                left -= len(block)

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        try:
            parsed = urlsplit(self.path)
            path = parsed.path
            engine = self.server.engine
            if not self.check(path.startswith("/api/")):
                return
            if path == "/":
                html = (WEB / "index.html").read_text("utf-8").replace("__FACTORY_KEY__", self.server.token)
                self.reply(html.encode(), mime="text/html; charset=utf-8")
            elif path == "/health":
                self.reply({"app": "zhapi-factory", "ok": True})
            elif path[1:] in STATIC:
                name = path[1:]
                source = CODE / name if name == "icon.svg" else WEB / name
                self.reply(source.read_bytes(), mime=STATIC[name] + "; charset=utf-8")
            elif path == "/internal/idle":
                current = engine.state()
                active = any(post["status"] in ("queued", "uploading", "submitting", "submitted", "review",
                                                "scheduled", "uncertain")
                             for c in current["cards"] for post in c.get("posts", {}).values())
                self.reply({"idle": not current["jobs"] and not active})
            elif path == "/api/state":
                after = int(parse_qs(parsed.query).get("after", ["-1"])[0])
                s = engine.state(after, 18 if after >= 0 else 0)
                if s is None:
                    self.reply(b"", 204)
                else:
                    self.reply(s)
            elif path == "/api/render":
                self.reply(engine.progress())
            elif path == "/api/meta":
                base = engine.media.root
                self.reply({"providers": MODELS, "automatic": agents.DEFAULT_MODEL, "efforts": EFFORTS,
                            "prompts": PROMPTS, "roles": ROLES,
                            "successors": SUCCESSORS, "folders": {"out": str(base / OUTPUT), "archive": str(base / ARCHIVE)},
                            "root": str(base), "free": shutil.disk_usage(base).free})
            elif path.startswith(("/movie/", "/poster/")):
                kind, cid = path[1:].split("/", 1)
                item = card(engine.state(), cid)
                file = engine.media.location(item)
                if kind == "movie":
                    self.stream(file)
                else:
                    self.reply(self.server.picture(item, file), mime="image/jpeg")
            else:
                self.reply({"error": "页面不存在"}, 404)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass
        except (ValueError, OSError, KeyError, subprocess.SubprocessError) as exc:
            self.reply({"error": clean_error(exc)}, 400)

    def do_POST(self):
        try:
            if not self.check(True):
                return
            length = int(self.headers.get("Content-Length", "-1"))
            required(0 < length <= MAX_REQ and self.headers.get_content_type() == "application/json",
                     "请求格式不支持")
            req = json.loads(self.rfile.read(length))
            required(isinstance(req, dict), "请求格式无效")
            engine = self.server.engine
            if self.path == "/api/action":
                self.reply(engine.action(req))
            elif self.path == "/api/folder":
                where = req.get("folder")
                allowed = {"out": OUTPUT, "archive": ARCHIVE}
                if where == "movie":
                    entry = card(engine.state(), req["card"])
                    folder = engine.media.location(entry).parent
                elif where in allowed:
                    folder = inside(engine.media.root, allowed[where])
                else:
                    raise Issue("目录不存在")
                os.startfile(str(folder))
                self.reply({"ok": True})
            else:
                self.reply({"error": "未知操作"}, 404)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass
        except (KeyError, TypeError, ValueError, AttributeError, OSError, IndexError) as exc:
            self.reply({"error": clean_error(exc) if isinstance(exc, (Issue, OSError)) else "参数不完整"}, 400)
        except Exception as exc:
            self.reply({"error": clean_error(exc)}, 500)
