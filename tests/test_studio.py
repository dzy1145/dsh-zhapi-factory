"""Director and subtitle invariants. No browser, speech service, model, or media required."""
import copy
import unittest
from support import runtime
from factory.agents import Issue, decode_structured
from factory.graph import create, node
from factory.studio import (CODEBOOK, captions, check_plan, directions, local_plan, split_lines,
                            stamp, subtitle_file)


class DirectorTests(unittest.TestCase):
    def setUp(self):
        self.story = dict(title="慢一秒", rule="回拨就会掉下一只闹钟。",
                          narration="在扎啤小镇，小麦从家里跑向车站。\n司机突然跳舞了，天上掉下一只闹钟！",
                          scenes=["出门", "跳舞", "闹钟"])
        self.parts = split_lines(self.story["narration"])
        self.worker = node(create(), "p1")

    def test_local_story_does_not_call_model(self):
        self.worker.update(director="本地分镜")
        shots = directions(self.worker, self.story, self.parts, lambda *_: self.fail("offline"))
        self.assertEqual(len(shots), len(self.parts))
        self.assertIn("车站", [v["place"] for v in shots])
        self.assertIn("跳舞", [v["action"] for v in shots])
        self.assertEqual(shots[-1]["prop"], "闹钟")
        for item in shots:
            for k, allowed in CODEBOOK.items():
                self.assertIn(item[k], allowed)

    def test_typography_and_narration_survive_splitting(self):
        for text in (self.story["narration"], "第二天……再来一次！"*15, "？太好了，\n来啦！",
                     "从第一页翻到最后一页这本书的页码却没有动过他突然知道了秘密。"):
            self.assertEqual(text, "".join(split_lines(text)))
        self.assertEqual(stamp(25), "00:00:01,042")
        self.assertEqual(stamp(3600*24), "01:00:00,000")

    def test_director_batches_and_discards_unknown_fields(self):
        count = 0
        def client(prompt, shape, **kwargs):
            nonlocal count
            count += 1
            self.assertIn("严格按顺序", prompt)
            self.assertTrue(kwargs["produce"])
            size = shape["properties"]["shots"]["minItems"]
            base = {k: v[0] for k,v in CODEBOOK.items()}
            return {"shots":[dict(base, partner=base["actor"], camera="双人", extra="discard")]*size}
        shots = directions(self.worker, self.story, ["小麦"]*61, client)
        self.assertEqual((len(shots), count), (61, 3))
        self.assertTrue(all(x["actor"] != x["partner"] and set(x) == set(CODEBOOK) for x in shots))

    def test_invalid_model_data_never_drives_renderer(self):
        for data in ({"shots":[]}, {"shots":[{"action":"unsupported"}]*len(self.parts)}):
            with self.assertRaises(Issue):
                directions(self.worker, self.story, self.parts, lambda *a, **k: data)
        self.assertEqual(decode_structured('\x60\x60\x60json\n{"ok":true}\n\x60\x60\x60'), {"ok":True})
        for text in ("not json", '["bad"]', '{"cut":'):
            self.assertRaises(Issue, decode_structured, text)

    def test_export_checks_every_cut_frame_and_subtitle(self):
        shots = local_plan(self.story, self.parts)
        subs = []
        for i, (shot, text) in enumerate(zip(shots,self.parts)):
            shot.update(start=i*48,end=(i+1)*48,text=text)
            subs.extend(captions(shot["start"], shot["end"], text))
        frames = len(shots)*48
        plan = dict(parts=shots, story=self.story, fps=24, frames=frames, volume=[.1]*frames, captions=subs)
        srt = subtitle_file(subs)
        check_plan(plan, self.story, srt)
        self.assertRaises(Issue, check_plan, plan, self.story, srt+"改动")
        self.assertRaises(Issue, check_plan, plan, dict(self.story, narration="换词"), srt)
        for key,value in (("start",2), ("text","错句"), ("prop","未知"), ("end",frames+1)):
            changed=copy.deepcopy(plan)
            changed["parts"][0][key]=value
            self.assertRaises(Issue, check_plan, changed, self.story, srt)
