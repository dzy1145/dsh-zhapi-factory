"""Speech stays local by default. The optional neural voices are chosen per production node."""
from __future__ import annotations

import array
import base64
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import wave
from pathlib import Path

from .agents import CODE, FLAGS, Issue, child_env, executable, packed
from .media import inside, run

INSTALL = threading.Lock()
NEURAL = {"云希": "zh-CN-YunxiNeural", "晓晓": "zh-CN-XiaoxiaoNeural", "云扬": "zh-CN-YunyangNeural"}
# The command is constant. Neither dialogue nor path is ever PowerShell code.
SAPI = r"""
$ErrorActionPreference='Stop'
[Console]::InputEncoding=[Text.UTF8Encoding]::new($false)
$data=ConvertFrom-Json -InputObject ([Console]::In.ReadToEnd())
$voice=New-Object -ComObject SAPI.SpVoice
$zh=$voice.GetVoices() | Where-Object {$_.GetAttribute('Language') -match '(^|;)(804|1004|404|C04)($|;)'} | Select-Object -First 1
if(!$zh){exit 12}
$voice.Voice=$zh
$voice.Rate=1
$voice.Volume=100
$i=0
foreach($text in $data.lines){
  $file=New-Object -ComObject SAPI.SpFileStream
  $file.Format.Type=22
  $file.Open([IO.Path]::Combine($data.dir, "$i.wav"),3,$false)
  try{$voice.AudioOutputStream=$file; $null=$voice.Speak([string]$text,16)}
  finally{$file.Close()}
  $i++
}
"""


def check(stop):
    if stop.is_set():
        raise Issue("已停止制作")


def local(parts, folder, stop):
    system = Path(os.environ["SystemRoot"]) / "System32" / "WindowsPowerShell" / "v1.0" / "powershell.exe"
    cmd = [str(system), "-NoProfile", "-NonInteractive", "-EncodedCommand",
           base64.b64encode(SAPI.encode("utf-16-le")).decode()]
    payload = packed(dict(dir=str(folder), lines=[x.strip() for x in parts])).encode()
    done = subprocess.run(cmd, input=payload, capture_output=True, timeout=300,
                          creationflags=FLAGS, cwd=folder, env=child_env())
    if done.returncode == 12:
        raise Issue("Windows 未安装中文语音，请安装中文语音包或选择微软在线旁白")
    if done.returncode:
        raise Issue("系统语音合成失败，请检查 Windows 中文语音包")
    timings = []
    output = folder / "input.wav"
    with wave.open(str(output), "wb") as dst:
        dst.setparams((1, 2, 22050, 0, "NONE", ""))
        for i in range(len(parts)):
            check(stop)
            with wave.open(str(folder / f"{i}.wav"), "rb") as src:
                if (src.getnchannels(), src.getsampwidth(), src.getframerate()) != (1, 2, 22050):
                    raise Issue("本机语音格式异常")
                values = array.array("h", src.readframes(src.getnframes()))
            start = next((k for k, v in enumerate(values) if abs(v) > 135), 0)
            end = next((k for k, v in enumerate(reversed(values)) if abs(v) > 135), 0)
            values = values[max(0, start-800):min(len(values), len(values)-end+1400)]
            if not values:
                raise Issue("本机语音为空")
            timings.append(dst.tell()/22050)
            dst.writeframes(values.tobytes())
            dst.writeframes(b"\0\0"*1250)
    return timings, output


def ensure_online(root, progress):
    lock = CODE / "voices.lock"
    if sys.version_info[:2] != (3, 12):
        raise Issue("在线语音需要 DSH 内置的 Python 3.12，当前可用本机中文语音")
    with INSTALL:
        dest = inside(root, ".factory", "voices-" + hashlib.sha256(lock.read_bytes()).hexdigest()[:12])
        if inside(dest, "edge_tts", "__init__.py").is_file():
            return dest
        progress("安装在线语音组件")
        for repo in ("https://mirrors.aliyun.com/pypi/simple", "https://pypi.tuna.tsinghua.edu.cn/simple",
                     "https://pypi.org/simple"):
            with tempfile.TemporaryDirectory(dir=dest.parent, prefix="voices-") as tmp:
                target = Path(tmp) / "site"
                try:
                    run([sys.executable, "-I", "-m", "pip", "--isolated", "--disable-pip-version-check",
                         "install", "--target", str(target), "--no-input", "--only-binary=:all:", "--no-deps",
                         "--require-hashes", "-r", str(lock), "--index-url", repo, "--timeout", "12",
                         "--retries", "1", "--no-compile"], tmp, 180)
                except (Issue, subprocess.TimeoutExpired):
                    continue
                if (target / "edge_tts/__init__.py").is_file():
                    target.rename(dest)
                    return dest
        raise Issue("在线语音组件未安装成功，可改用本机中文语音")


def neural(root, parts, voice, folder, progress, stop):
    library = ensure_online(root, progress)
    progress("微软在线旁白 · " + voice)
    check(stop)
    try:
        run([sys.executable, "-I", "-B", "-X", "utf8", str(CODE / "speak.py"), str(library),
             str(folder), NEURAL[voice]], folder, 360)
    except (Issue, subprocess.TimeoutExpired):
        raise Issue("在线旁白失败，请检查网络或改用本机中文语音") from None
    words = json.loads((folder / "words.json").read_text("utf-8"))
    if not words:
        raise Issue("在线语音未返回时间轴")
    check(stop)
    output = folder / "input.wav"
    run([executable("ffmpeg"), "-nostdin", "-v", "error", "-i", str(folder / "raw.mp3"),
         "-ac", "1", "-ar", "22050", str(output)], folder)
    # Align token counts at punctuation boundaries, accounting for numbers expanded by TTS.
    weight = lambda text: max(1, len(re.sub(r"[\W_]", "", text)))
    source_total = sum(map(weight, parts))
    spoken_total = sum(weight(w[0]) for w in words)
    timings = [0.]
    i = spoken = previous = 0
    for part in parts[:-1]:
        previous += weight(part)
        boundary = previous * spoken_total / source_total
        while i+1 < len(words) and spoken + .5 * weight(words[i][0]) < boundary:
            spoken += weight(words[i][0])
            i += 1
        timings.append(words[i][1])
    return timings, output


def length(path):
    with wave.open(str(path), "rb") as file:
        return file.getnframes() / file.getframerate()


def narrate(root, folder, parts, node, progress, stop):
    voice = node.get("voice", "系统中文语音")
    progress("合成旁白 · " + voice)
    with tempfile.TemporaryDirectory(dir=folder, prefix="voice-") as tmp:
        tmp = Path(tmp)
        (tmp/"text.txt").write_text("".join(parts), encoding="utf-8")
        if voice in NEURAL:
            times, audio = neural(root, parts, voice, tmp, progress, stop)
        else:
            times, audio = local(parts, tmp, stop)
        check(stop)
        duration = length(audio)
        if duration < 1 or duration > 1600:
            raise Issue("配音长度异常")
        speed = max(1., duration/(node["seconds"]-.46))
        if speed > 1.65:
            raise Issue("旁白过长，请缩短剧本或提高制作节点的时长上限")
        result = tmp / "speech.wav"
        run([executable("ffmpeg"), "-v", "error", "-nostdin", "-i", str(audio), "-af",
             f"atempo={speed:.6f},highpass=f=70,loudnorm=I=-16:TP=-1.5:LRA=7,apad=pad_dur=0.30",
             "-ar", "48000", "-ac", "1", str(result)], tmp, 360)
        dur = length(result)
        frames = math.ceil(dur * 24)
        if frames > node["seconds"] * 24 or frames < len(parts)*3:
            raise Issue("音轨无法在目标时长内排布，请调整制作时长")
        target = inside(folder, "旁白.wav")
        envelope = []
        with wave.open(str(result), "rb") as wav:
            for _ in range(frames):
                data = array.array("h", wav.readframes(2000))
                rms = math.sqrt(sum(v*v for v in data)/max(1,len(data)))
                envelope.append(round(min(1.,rms/5300), 3))
        if max(envelope) < .04:
            raise Issue("旁白为静音，停止制作")
        result.replace(target)
        points = [0]
        for i, at in enumerate(times[1:], 1):
            end = frames-3*(len(times)-i)
            points.append(min(end, max(points[-1]+3, round(at * (dur-.30)/duration*24))))
        return points + [frames], envelope
