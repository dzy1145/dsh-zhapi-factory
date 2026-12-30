"""Offline graph tests and test-only media fixture."""
import tempfile
import unittest
from pathlib import Path

from support import runtime
from factory import agents
from factory.control import operate
from factory.graph import (add_stories, card, connect, create, fail, make_node, node, schedule, set_after)
from factory.media import ARCHIVE, OUTPUT, Media, digest, inside, stage_path
from factory.writing import learning_material, parse_batch, valid_story


def story(i):
    return {"title": f"纸飞机{i}", "rule": "只有写着地址的纸才能飞。", "scenes": ["纸张", "起飞", "落地"],
            "narration": "在扎啤小镇，" + "一张纸从窗口飞出去，绕着小镇转了一整圈。" * 16 + f"最后一张{i}"}


def act(s, c, action, **args):
    operate(s, dict(id=c["id"], version=c["version"], action=action, **args))


class GraphTests(unittest.TestCase):
    def setUp(self):
        self.s = create()
        self.items = add_stories(self.s, node(self.s, "writer"), [story(i) for i in range(5)])

    def test_review_gate_and_fifo(self):
        s = self.s
        self.assertEqual(schedule(s), [])
        self.assertEqual([c["state"] for c in self.items], ["review"]*5)
        node(s, "desk")["review"] = False
        self.assertEqual(schedule(s), [])  # a settings change cannot approve pending scripts
        for i in [2, 4, 1, 0, 3]:
            act(s, self.items[i], "approve")
        self.assertEqual([t["card"] for t in schedule(s)], [self.items[i]["id"] for i in [2, 4, 1]])
        self.assertEqual(schedule(s), [])
        self.assertEqual(s["nextNumber"], 4)
        self.assertEqual(len(set(c.get("clip") for c in self.items[:5] if c.get("clip"))), 3)
        self.assertEqual(self.items[0]["state"], "queued")
        self.assertRaises(agents.Issue, act, s, self.items[1], "approve")

    def test_route_pause_capacity_and_reprioritize(self):
        s = self.s
        node(s, "desk")["review"] = False
        s["paused"] = True
        self.assertFalse(schedule(s))
        s["limit"] = 1
        node(s, "p1")["enabled"] = False
        s["paused"] = False
        operate(s, dict(action="toggleEdge", graphRev=0, source="desk", target="p2"))
        tasks = schedule(s)
        self.assertEqual([t["node"] for t in tasks], ["p3"])
        act(s, self.items[-1], "queue", first=True, target="p2")
        operate(s, dict(action="toggleEdge", graphRev=1, source="desk", target="p2"))
        self.assertFalse(schedule(s))
        s["limit"] = 2
        self.assertEqual(schedule(s)[0]["card"], self.items[-1]["id"])

    def test_direct_connection_and_cycle_rejection(self):
        s = self.s
        operate(s, dict(action="cut", graphRev=0, source="writer", target="desk"))
        self.assertFalse(schedule(s))
        connect(s, "writer", "p1")
        self.assertEqual(schedule(s)[0]["node"], "p1")
        s["nodes"].append(make_node("editor", "编辑", 0, 0, "dsh", "editor"))
        connect(s, "desk", "editor")
        with self.assertRaisesRegex(agents.Issue, "循环"):
            connect(s, "editor", "desk")
        self.assertRaises(agents.Issue, connect, s, "out", "writer")
        self.assertRaises(agents.Issue, connect, s, "writer", "p1")

    def test_renaming_data_and_preferences(self):
        s, c = self.s, self.items[0]
        schedule(s)
        act(s, c, "like", liked=True)
        self.assertEqual(learning_material(node(s, "writer"), s["cards"])[0], [c["story"]])
        act(s, c, "edit", story=story(23))
        self.assertEqual(len(c["versions"]), 1)
        act(s, c, "reject")
        act(s, c, "restore")
        self.assertEqual(c["state"], "review")
        for title in ("../escape", " ", "《》", "a:b", "影片.mp4.", "路径\\名称"):
            with self.assertRaises(agents.Issue):
                valid_story(dict(story(1), title=title))
        with self.assertRaises(agents.Issue):
            parse_batch({"stories": [story(1), story(1)]}, 2)

    def test_film_gates_and_disconnected_outputs(self):
        s, c = self.s, self.items[0]
        n = node(s, "p1")
        n["review"] = node(s, "out")["review"] = True
        c["hash"] = "mock"
        set_after(s, c, n)
        self.assertEqual(c["state"], "filmReview")
        act(s, c, "approve")
        operate(s, dict(action="cut", graphRev=0, source="p1", target="out"))
        schedule(s)
        self.assertEqual(c["state"], "queued")
        connect(s, "p1", "out")
        schedule(s)
        self.assertEqual(c["state"], "filmReview")
        act(s, c, "approve")
        self.assertEqual(schedule(s)[0]["kind"], "delivering")

    def test_failed_node_quarantines_and_can_transfer_the_same_order(self):
        s, c = self.s, self.items[0]
        schedule(s)
        act(s, c, "approve", target="p1")
        job = schedule(s)[0]
        original = c["number"], c["clip"]
        fail(s, job, "渲染错误")
        self.assertTrue(node(s, "p1")["blocked"])
        act(s, self.items[1], "approve", target="p1")
        self.assertFalse(schedule(s))
        act(s, c, "retry", target="p2")
        self.assertEqual(schedule(s)[0]["node"], "p2")
        self.assertEqual(original, (c["number"], c["clip"]))
        operate(s, {"action": "unblock", "id": "p1"})
        self.assertEqual(schedule(s)[0]["node"], "p1")

    def test_failed_manual_edit_is_still_reviewable(self):
        s, c = self.s, self.items[0]
        schedule(s)
        operate(s, dict(action="rewrite", id="writer", card=c["id"], version=c["version"]))
        fail(s, s["jobs"]["writer"], "会话离线")
        self.assertEqual(c["state"], "review")
        self.assertEqual(c["story"], story(0))
        self.assertEqual(schedule(s), [])

    def test_path_components_are_checked_even_before_creation(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name)
            self.assertEqual(inside(root, "不存在", "文件"), root / "不存在/文件")
            for wrong in ("..", "../a", "x:y", ".. ", "", "name.", None):
                with self.assertRaises(agents.Issue):
                    inside(root, "未创建", wrong)


class DummyMedia(Media):
    """Simulate the render only. Real file moves, receipts and storage are exercised."""
    def verify(self, c):
        file = stage_path(self.root, c)
        file.parent.mkdir(parents=True, exist_ok=True)
        with file.open("xb") as f:
            f.write(c["id"].encode())
        return {"hash": digest(file), "size": file.stat().st_size, "frames": 240, "seconds": 10}

    def clean(self, c):
        return {"backup": "", "preserved": []}
