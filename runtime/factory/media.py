"""Only checked, fully written files become visible to the publishing folder."""
from __future__ import annotations

import hashlib
import json
import os
import re
import stat
import subprocess
from pathlib import Path
from fractions import Fraction

from .agents import FLAGS, Issue, ROOT, child_env, executable
from .writing import valid_title

OUTPUT = "待发布"
ARCHIVE = "已发布"


def inside(root: Path, *parts: str):
    """Reject traversal, NTFS junctions and symlinks, including intermediate components."""
    root = root.absolute()
    path = root
    # Windows non-strict resolve() can produce different paths when another worker creates
    # a previously missing ancestor between two calls. Only resolve actual filesystem objects.
    for index, part in enumerate(("", *parts)):
        if index:
            if (not isinstance(part, str) or not part or part.rstrip(". ") != part
                    or Path(part).name != part or any(k in part for k in (":", "\\", "/", "\0"))):
                raise Issue("路径无效")
            path /= part
        try:
            info = path.lstat()
        except FileNotFoundError:
            continue
        if stat.S_ISLNK(info.st_mode) or getattr(info, "st_file_attributes", 0) & 1024:
            raise Issue("不能读写链接或联接点")
        if path != root and not path.resolve(strict=True).is_relative_to(root.resolve(strict=True)):
            raise Issue("路径超出项目")
    return path


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def run(cmd, cwd, timeout=120, env=None):
    p = subprocess.run(cmd, cwd=cwd, env=env or child_env(), capture_output=True,
                       stdin=subprocess.DEVNULL, timeout=timeout, creationflags=FLAGS)
    if p.returncode:
        message = re.sub(r"\x1b\[[0-9;]*m", "", p.stderr.decode("utf-8", "replace"))
        raise Issue((message.strip() or f"{Path(cmd[0]).name} 异常退出")[-380:])
    return p.stdout.decode("utf-8-sig", "replace").strip()


def number_name(card):
    return f"{card['number']:03d} {valid_title(card['story']['title'])}.mp4"


def clip_path(root, card):
    clip = card["clip"]
    if not re.fullmatch(r"zf[0-9]+_[0-9a-f]{10}", clip):
        raise Issue("工厂片集编号无效")
    return inside(root, "制作", clip)


def stage_path(root, card):
    return inside(clip_path(root, card), "成片.mp4")


class Media:
    def __init__(self, root=ROOT):
        self.root = root
        for name in (OUTPUT, ARCHIVE, ".factory"):
            inside(root, name).mkdir(exist_ok=True)

    def existing(self):
        return []

    def location(self, card):
        if card["state"] in ("published", "ready", "receipt"):
            folder = ARCHIVE if card["state"] == "published" or card.get("relocated") else OUTPUT
            return inside(self.root, folder, number_name(card))
        if card.get("hash"):
            return stage_path(self.root, card)
        raise Issue("还没有已验收的成片")

    def external_state(self, card):
        """A disappearance alone never means published. Verify the corresponding destination."""
        name = number_name(card)
        if inside(self.root, OUTPUT, name).is_file():
            return ""
        target = inside(self.root, ARCHIVE, name)
        if not target.is_file():
            return "待发布原件缺失"
        if target.stat().st_size != card["size"] or digest(target) != card["hash"]:
            return "已发布目录中的同名文件与原片不符"
        return "moved"

    def render_progress(self, card):
        file = inside(clip_path(self.root, card), "进度.json")
        if file.is_file():
            data = json.loads(file.read_text("utf-8"))
            return {"frames": int(data["frames"]), "total": int(data["total"])}

    def verify(self, card):
        folder = clip_path(self.root, card)
        film = stage_path(self.root, card)
        if not film.is_file():
            raise Issue("没有找到本集的高清竖屏成片")
        plan = json.loads(inside(folder, "分镜.json").read_text("utf-8"))
        speech = card["story"]["narration"]
        if plan["story"] != card["story"] or "".join(t["text"] for t in plan["parts"]) != speech:
            raise Issue("分镜与批准的剧本不一致")
        if not inside(folder, "字幕.srt").is_file():
            raise Issue("未找到字幕")
        info = json.loads(run([executable("ffprobe"), "-v", "error", "-show_streams", "-show_format",
                               "-of", "json", str(film)], folder))
        v = next((x for x in info["streams"] if x["codec_type"] == "video"), {})
        a = next((x for x in info["streams"] if x["codec_type"] == "audio"), {})
        duration = float(info["format"]["duration"])
        if (v.get("codec_name") != "h264" or a.get("codec_name") != "aac" or v.get("pix_fmt") != "yuv420p" or
                (v.get("width"), v.get("height")) != (1080, 1920) or Fraction(v["avg_frame_rate"]) != 24):
            raise Issue("规格不符，需要 1080 × 1920、24 fps、H.264、AAC")
        if (int(v.get("nb_frames", 0)) != plan["frames"] or abs(duration - plan["frames"]/24) > .13 or
                abs(float(a.get("duration", 0)) - duration) > .18):
            raise Issue("画面或音轨长度不完整")
        run([executable("ffmpeg"), "-nostdin", "-v", "error", "-xerror", "-threads", "3",
             "-i", str(film), "-map", "0:v:0", "-map", "0:a:0", "-f", "null", "-"], folder, 1200)
        return dict(hash=digest(film), seconds=duration, frames=plan["frames"], size=film.stat().st_size)

    def clean(self, card):
        folder = clip_path(self.root, card)
        if digest(stage_path(self.root, card)) != card["hash"]:
            raise Issue("成片在验收后被改动，请重新核验")
        return dict(backup=str(folder), preserved=["分镜.json", "字幕.srt", "旁白.wav"])


    def ensure_available(self, card):
        name = number_name(card)
        for directory in (OUTPUT, ARCHIVE):
            if inside(self.root, directory, name).exists():
                raise Issue(f"{directory} 中已有同名文件，未覆盖")

    def move(self, card, publish=False):
        name = number_name(card)
        src = inside(self.root, OUTPUT, name) if publish else stage_path(self.root, card)
        dst = inside(self.root, ARCHIVE if publish else OUTPUT, name)
        if not src.exists() and dst.is_file() and digest(dst) == card["hash"]:
            return name  # Recovery after rename but before the state commit.
        if not src.is_file() or digest(src) != card["hash"]:
            raise Issue("找不到对应成片或校验值已变化，未转移")
        if dst.exists():
            raise Issue("目标文件已存在，未覆盖")
        if os.name == "nt":
            os.rename(src, dst)  # Same-volume and no clobber on Windows.
        else:
            os.link(src, dst)
            src.unlink()
        return name
