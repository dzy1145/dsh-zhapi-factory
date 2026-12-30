"""Exclusively own a local workspace until the parent DSH host closes its pipe."""
import contextlib
import json
import msvcrt
import os
from pathlib import Path
import sys
import threading
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))


def main():
    boot = json.loads(sys.stdin.readline())
    root = Path(boot["root"])
    os.environ["ZHAPI_ROOT"] = str(root)
    from factory import agents
    agents.BIN.update(boot["runtime"])
    from factory.server import Server
    from factory.media import inside
    with inside(root, ".factory", "owner.lock").open("a+b") as lock:
        lock.seek(0)
        try:
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            agents.emit(kind="error", error="该工作区已在另一个 DSH 窗口运行")
            return
        with Server(0) as server:
            server.guard = boot.pop("pass")
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            agents.emit(kind="ready", port=server.server_port)
            try:
                for line in sys.stdin:
                    msg = json.loads(line)
                    if msg.get("kind") == "models":
                        agents.MODELS["dsh"] = ["自动", *dict.fromkeys(msg["models"])]
                        agents.DEFAULT_MODEL = msg["pick"]
                    else:
                        agents.respond(msg)
            finally:
                server.shutdown()
                engine = server.engine
                with engine.mutex:
                    engine.running = False
                    engine.event.set()
                    for stop in engine.workers.values():
                        stop.set()
                until = time.monotonic()+6
                while engine.workers and time.monotonic() < until:
                    time.sleep(.1)
                if not engine.workers:
                    engine.store.close()


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        with contextlib.suppress(Exception):
            print(json.dumps(dict(kind="error", error="启动失败 · " + type(exc).__name__)), flush=True)
        raise
