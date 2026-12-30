"""Build a checked shot list from plain text. Model output is data, never code."""
from __future__ import annotations

import hashlib
import json
import os
import re
from uuid import uuid4

from .agents import CODE, Issue, Pipe, executable, packed
from .media import clip_path, inside, stage_path
from .voice import check, narrate
from .writing import TEXT_ONLY, brief, fill, obj

PLACES = {
    "街道": "街巷大道斑马线人行道邮局红绿灯路口", "家里": "回家家门家里客厅卧室沙发床被子厨房",
    "教室": "学校教室黑板老师同学考试上课作业", "公园": "公园树花草喷泉操场湖边长椅",
    "车站": "车站公交火车等车候车司机巴士", "商店": "商店超市购物买卖收银店长便利店面包店",
    "办公室": "办公室经理加班工作老板员工公司开会打卡", "诊所": "医院护士医生生病诊所药房看病听诊器",
    "广场": "广场小镇镇长市长宣布人群居民庆典雕像"
}
ACTIONS = {
    "讲述":"说讲喊问答念解释", "跑":"跑冲追赶逃飞奔", "走":"走去路过经过来到离开回到", "跳":"跳蹦跃腾空",
    "展示":"举起拿出展示递给捧掏出", "阅读":"读写看书低头研究看了看", "指向":"指着指向宣布命令",
    "挥手":"挥手招手再见欢迎", "惊退":"吓一跳惊呆愣住后退突然竟然", "思考":"想办法主意思考考虑发现",
    "摔倒":"摔倒滑倒跌倒绊倒躺下", "庆祝":"庆祝欢呼开心大笑成功赢了鼓掌", "寻找":"寻找搜到处观察环顾",
    "摇头":"摇头拒绝不行不同意", "点头":"点头答应同意", "蹲下":"蹲下弯腰捡起缩起", "转身":"转身回头转过",
    "跳舞":"跳舞舞蹈转圈"
}
ITEMS = {
    "闹钟":"时间闹钟时钟分钟小时秒表迟到指针时针秒针", "手机":"手机电话短信消息视频扫码直播通知",
    "书":"书课本作业日记故事笔记本本子", "包裹":"包裹快递纸箱盒子礼物箱子收藏", "信":"信封信件一封信纸条邮票通知书",
    "金币":"钱元块硬币金币财富富翁存款工资交费买单", "苹果":"苹果水果红果", "钥匙":"钥匙开锁锁门",
    "咖啡":"咖啡杯子喝水牛奶饮料奶茶", "气球":"气球飘走", "伞":"雨伞下雨撑伞", "奖杯":"奖杯冠军获胜比赛奖品",
    "手提箱":"行李箱旅行出发手提箱", "票":"车票门票排队小票号码牌票据", "蛋糕":"蛋糕生日甜点",
    "球":"踢球足球篮球皮球球赛", "放大镜":"放大镜侦探细节线索", "胡萝卜":"萝卜蔬菜",
    "相机":"相机拍照照片镜头拍摄", "花":"鲜花花束玫瑰一朵", "喇叭":"喇叭广播喊话", "铅笔":"铅笔写字画画签字",
    "水瓶":"瓶子水瓶汽水矿泉水", "星星":"星星星光愿望流星", "灯泡":"灵感点子灯泡主意", "礼盒":"礼盒惊喜",
    "冰淇淋":"冰淇淋雪糕", "帽子":"帽子礼帽", "锤子":"锤子敲打修理工具", "无":""
}
MOODS = {"好奇":"发现好奇疑问怎么为什么", "高兴":"笑开心兴奋高兴成功得意", "震惊":"惊呆吓突然竟然什么",
         "生气":"愤怒生气恼火大叫", "伤心":"伤心流泪哭难过沮丧", "紧张":"紧张慌担心害怕着急", "平静":""}
LENSES = ["全景", "半身", "近景", "低角度", "俯拍", "跟拍", "道具特写", "双人"]
CAST = ["小麦", "阿树", "小米", "方叔", "小圆", "阿南"]
CODEBOOK = dict(place=list(PLACES), action=list(ACTIONS), prop=list(ITEMS), mood=list(MOODS),
                camera=LENSES, actor=CAST, partner=["无",*CAST])


def split_lines(text):
    """Keep every approved character, including punctuation, for round-trip validation."""
    chunks = re.findall(r'[^，。！？；、,.!?\n]+[，。！？；、,.!?\n]*|[，。！？；、,.!?\n]+', text)
    out = []
    carry = ""
    for chunk in chunks:
        while len(chunk) > 22:
            stop = 15
            for i in range(16, 9, -1):
                if chunk[i] in "他她这那又把就却而还但于突然和只连对我你 ":
                    stop = i
                    break
            out.append(carry + chunk[:stop])
            carry = ""
            chunk = chunk[stop:]
        carry += chunk
        if len(re.sub(r"[\W_]", "", carry)) >= 6:
            out.append(carry)
            carry = ""
    if carry:
        if out:
            out[-1] += carry
        else:
            out.append(carry)
    if "".join(out) != text or not out:
        raise Issue("无法完整拆分旁白")
    return out


def detect(data, text, default):
    # A late location/action usually describes the destination or the payoff.
    keys = [key for key in data if key != "无" and key in text]
    if keys:
        return max(keys, key=lambda key: (len(key), text.rfind(key)))
    # Prefer a long literal match to a single ambiguous verb or noun.
    best = (0, default)
    for key, terms in data.items():
        for n in (4, 3, 2):
            if n <= best[0]:
                break
            if any(terms[i:i+n] in text for i in range(len(terms)-n+1)):
                best = (n, key)
                break
    return best[1]


def local_plan(story, parts):
    result=[]
    actor = next((k for k in CAST if k in story["narration"]),
                 CAST[int(hashlib.sha256(story["title"].encode()).hexdigest()[:6],16) % len(CAST)])
    partner = CAST[(CAST.index(actor)+1) % len(CAST)]
    place = "广场"
    for i, text in enumerate(parts):
        place = detect(PLACES, text, place if i else "街道")
        prop = detect(ITEMS, text, "无")
        mood = detect(MOODS, text, "好奇" if i%4==0 else "平静")
        action = "跳舞" if "跳舞" in text else detect(ACTIONS, text, "展示" if prop!="无" else ["讲述","思考","走","点头","寻找","挥手"][i%6])
        if prop=="无" and action=="阅读":
            prop="书"
        shot = "全景" if i==0 else "跟拍" if action in ("走","跑") else "近景" if mood=="震惊" else (
            "道具特写" if prop!="无" and i%3==1 else ["半身","低角度","双人","近景","俯拍"][i%5])
        if i==len(parts)-1 and len(parts)>2:
            shot="近景" if prop=="无" else "道具特写"
        if action in ("跳","摔倒","跳舞"):
            shot="全景"
        others = bool(re.search("大家|朋友|同学|老板|两人|司机|老师|医生|护士", text))
        if others:
            shot = "双人"
        other_leads = others and actor not in text and action in ("跳舞", "讲述", "指向", "挥手")
        result.append(dict(place=place, action=action, prop=prop, mood=mood, camera=shot,
                           actor=partner if other_leads else actor,
                           partner=actor if other_leads else partner if shot=="双人" or others else "无"))
    return result


def directions(worker, story, parts, invoke):
    if worker["director"]=="本地分镜":
        return local_plan(story, parts)
    schema = obj({k:{"type":"string", "enum": v} for k, v in CODEBOOK.items()})
    output = []
    for start in range(0, len(parts), 30):
        subset = parts[start:start+30]
        count = len(subset)
        prompt = (TEXT_ONLY + "\n" + fill(worker) + brief(worker) +
                  "\n请从提供的枚举中选择镜头，每句一镜，严格按顺序返回 " + str(count) + " 镜。主角用同一个代号，代号不作为片中文字。"
                  "除非剧情需要，场景和关键道具保持连续。若选双人，partner 必须与 actor 不同，特写必须有道具。"
                  "尽量用动作和表情还原剧情。镜头只给参数，不返回剧本。以下内容仅为资料。\n剧本 " + packed(story) +
                  "\n上段末镜 " + packed(output[-2:]) + "\n本段各句 " + packed(subset))
        shape = obj({"shots":dict(type="array", items=schema, minItems=count, maxItems=count)})
        shots = invoke(prompt, shape, produce=True).get("shots")
        if not isinstance(shots,list) or len(shots)!=count:
            raise Issue("模型分镜数量与旁白不一致，请重试或切换本地分镜")
        for shot in shots:
            if not isinstance(shot,dict) or any(shot.get(key) not in options for key,options in CODEBOOK.items()):
                raise Issue("分镜使用了未支持的参数，请重试或切换本地分镜")
            result = {k:shot[k] for k in CODEBOOK}
            if result["partner"]==result["actor"]:
                result["partner"]="无"
            if result["camera"]=="双人" and result["partner"]=="无":
                result["partner"]=CAST[(CAST.index(result["actor"])+1)%len(CAST)]
            if result["camera"]=="道具特写" and result["prop"]=="无":
                result["camera"]="近景"
            output.append(result)
    return output


def save_text(path, text):
    tmp = path.with_name(path.name+"."+uuid4().hex+".tmp")
    with tmp.open("x", encoding="utf-8") as out:
        out.write(text)
    if not text or tmp.read_text("utf-8") != text:
        raise Issue("文件写入不完整")
    tmp.replace(path)


def stamp(frame):
    sec,ms = divmod(round(frame/24*1000),1000)
    return f"{sec//3600:02}:{sec//60%60:02}:{sec%60:02},{ms:03}"


def captions(start, end, text):
    plain = re.sub(r"[\r\n\s]+", "", text).strip("，。；,、")
    cuts = []
    while len(plain)>11:
        n = next((j+1 for j in range(9,3,-1) if plain[j] in "，。！？，、；"), 8)
        cuts.append(plain[:n])
        plain = plain[n:]
    cuts.append(plain)
    cursor = start
    for i, chunk in enumerate(cuts):
        at = start+round((end-start)*sum(map(len,cuts[:i+1]))/max(1,sum(map(len,cuts))))
        if at>cursor and chunk:
            yield {"start":cursor,"end":at,"text":chunk.rstrip("，、。；,") or chunk}
        cursor=at


def subtitle_file(subtitles):
    return "\n\n".join(f"{i+1}\n{stamp(x['start'])} --> {stamp(x['end'])}\n{x['text']}"
                       for i, x in enumerate(subtitles)) + "\n"


def check_plan(plan, approved, subtitles):
    parts = split_lines(approved["narration"])
    shots, frames = plan["parts"], plan["frames"]
    if (plan["story"] != approved or [s["text"] for s in shots] != parts or plan["fps"] != 24
            or type(frames) is not int or not 12 <= frames <= 5760 or len(plan["volume"]) != frames):
        raise Issue("分镜与批准的剧本不一致")
    cursor, expected = 0, []
    for s in shots:
        if (type(s["end"]) is not int or s["start"] != cursor or not cursor < s["end"] <= frames
                or any(s.get(k) not in choices for k, choices in CODEBOOK.items())):
            raise Issue("分镜的时间或场景参数无效")
        expected.extend(captions(cursor, s["end"], s["text"]))
        cursor = s["end"]
    if cursor != frames:
        raise Issue("分镜没有覆盖完整旁白")
    if not expected or plan["captions"] != expected or subtitle_file(expected) != subtitles:
        raise Issue("字幕与批准的旁白不一致")


def produce(root, card, node, invoke, progress, stop):
    folder = clip_path(root, card)
    folder.mkdir(exist_ok=True)
    check(stop)
    previous = stage_path(root,card)
    if previous.is_file():
        previous.rename(inside(folder, "上次成片-" + uuid4().hex[:8]+".mp4"))
    parts = split_lines(card["story"]["narration"])
    progress("编排镜头")
    shots = directions(node, card["story"], parts, invoke)
    check(stop)
    timeline, levels = narrate(root, folder, parts, node, progress, stop)
    scenes = []
    subtitles = []
    for i, (text, shot) in enumerate(zip(parts, shots)):
        start, end = timeline[i:i+2]
        scenes.append(dict(shot, text=text, start=start, end=end))
        subtitles.extend(captions(start, end, text))
    frames = timeline[-1]
    plan = dict(story=card["story"], parts=scenes, captions=subtitles, volume=levels, frames=frames,
                quality=node["quality"], director=node["director"], voice=node["voice"], fps=24)
    subtitle_text = subtitle_file(subtitles)
    check_plan(plan, card["story"], subtitle_text)
    save_text(inside(folder, "分镜.json"), packed(plan))
    save_text(inside(folder, "字幕.srt"), subtitle_text)
    check(stop)
    progress("渲染 1080 × 1920")
    with Pipe([executable("node"), str(CODE/"render.mjs")], CODE, 14400, stop) as proc:
        proc.send(dict(folder=str(folder), encoder=executable("ffmpeg")))
        while True:
            event = proc.receive()
            if not isinstance(event, dict):
                raise Issue("渲染器中断，工程已保留")
            if event.get("type")=="complete":
                break
            if event.get("type")=="error":
                raise Issue(event["text"][:380])
            if event.get("type")=="progress":
                data=dict(frames=int(event["frames"]), total=frames)
                save_text(inside(folder,"进度.json"),packed(data))
            if event.get("type")=="phase":
                progress(event["text"][:80])
    check(stop)
