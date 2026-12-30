"""No live platform access. Exercise the real SQLite scheduler, receipts and local media guards."""
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from support import runtime
from factory import creator, publishing as dy
from factory.agents import Issue
from factory.control import operate
from factory.engine import Factory
from factory.graph import create, install_douyin, node, now, schedule
from factory.media import OUTPUT, ARCHIVE, digest, number_name
from test_factory import DummyMedia, story

ACCOUNT = "zhapi_test_1"


def ready(s, k, root=None):
    c = dict(id="film"+str(k), at="out", story=story(k), number=k, version=1, order=k, state="ready",
             created=now(), liked=False, hash=str(k), size=1, producer="测试")
    c["filename"] = number_name(c)
    if root:
        file = root / OUTPUT / c["filename"]
        with file.open("xb") as f:
            f.write(str(k).encode())
        c.update(hash=digest(file), size=file.stat().st_size)
    s["cards"].append(c)
    return c


def item(c, mode="now", when=0):
    return dict(id=c["id"], version=c["version"], hash=c["hash"], mode=mode,
                when=when, title="新片"+str(c["number"]), caption="扎啤小镇 #原创动画")


def request(*items):
    return dict(action="dyQueue", items=list(items), account=ACCOUNT, confirmed=True)


def config(s, auto=True, mode="native"):
    p = s["publishing"]
    return dict(action="dySettings", version=p["version"], account=ACCOUNT, mode=mode, auto=auto, confirmed=True,
                slots=["20:00", "10:00"], title=p["title"], caption=p["caption"])


class PlanTests(unittest.TestCase):
    def setUp(self):
        self.s = create()
        self.p = self.s["publishing"]
        self.p.update(connected=True, account=ACCOUNT)
        self.c = ready(self.s, 1)

    def test_upgrade_preserves_paused_route_and_cards(self):
        s = self.s
        s.pop("publishing")
        s["nodes"].remove(node(s, "douyin"))
        s["edges"] = [e for e in s["edges"] if "douyin" not in (e["target"], e["source"])]
        s["edges"].append(dict(source="out", target="archive", enabled=False))
        install_douyin(s)
        install_douyin(s)
        self.assertEqual(len(s["nodes"]), 8)
        self.assertFalse(dy.route(s))
        self.assertTrue(node(s, "douyin")["review"])
        self.assertEqual(s["cards"], [self.c])
        self.assertNotIn("post", self.c)

    def test_settings_require_confirmation_and_reject_duplicate_slots(self):
        s, c = self.s, self.c
        for args in (dict(confirmed=False), dict(slots=["10:30"]*2), dict(slots=["25:00"]), dict(account="other")):
            self.assertRaises(Issue, operate, s, config(s) | args)
        self.assertRaises(Issue, operate, s, dict(action="configure", id="douyin", graphRev=0, values={"review": False}))
        self.assertRaises(Issue, operate, s, request(item(c)) | dict(confirmed=False))
        self.assertRaises(Issue, operate, s, request(item(c)) | dict(account="wrong"))
        self.assertRaises(Issue, operate, s, request(item(c) | dict(hash="wrong")))
        self.assertRaises(Issue, operate, s, request(item(c, "native", now()-60_000)))
        self.assertRaises(Issue, operate, s, request(item(c, "native", (now()//60_000+100)*60_000)))
        self.assertRaises(Issue, operate, s, request(item(c, "now", now()+60_000)))

    def test_automatic_slots_exclude_old_copies_and_keep_original_queue(self):
        s = self.s
        operate(s, config(s))
        self.assertNotIn("post", self.c)
        a, b, copy = (ready(s, i) for i in (2, 3, 4))
        copy["original"] = "old"
        for c in (a, b, copy):
            dy.new_output(s, c)
        self.assertNotIn("post", copy)
        self.assertLess(a["post"]["when"], b["post"]["when"])
        self.assertIn(dy.when_text(a["post"]["when"])[11:], ["20:00", "10:00"])
        self.assertIn("002", a["post"]["title"])
        operate(s, request(item(self.c, "local", (now()//60_000+5)*60_000)))
        operate(s, config(s, False))
        self.assertEqual(dy.status(a), "cancelled")
        self.assertEqual(dy.status(self.c), "queued")

    def test_local_due_expiry_and_cancel(self):
        s, c = self.s, self.c
        at = (now()//60_000+15)*60_000
        operate(s, request(item(c, "local", at)))
        self.assertIsNone(dy.dispatch(s))
        with patch.object(dy, "now", return_value=at+dy.LOCAL_GRACE+1):
            self.assertIsNone(dy.dispatch(s))
            self.assertEqual(dy.status(c), "error")
        operate(s, request(item(c, "local", at)))
        operate(s, dict(action="dyCancel", id=c["id"], version=c["version"]))
        self.assertEqual(dy.status(c), "cancelled")

    def test_commit_checkpoint_rechecks_wires_and_account(self):
        s, c = self.s, self.c
        operate(s, request(item(c)))
        job = dy.dispatch(s)
        self.assertRaises(Issue, dy.checkpoint, s, c, job, "commit")
        dy.checkpoint(s, c, job, "upload")
        self.assertRaises(Issue, dy.checkpoint, s, c, job, "upload")
        node(s, "out")["enabled"] = False
        self.assertRaises(Issue, dy.checkpoint, s, c, job, "commit")
        node(s, "out")["enabled"] = True
        s["publishing"]["account"] = "wrong"
        self.assertRaises(Issue, dy.checkpoint, s, c, job, "commit")
        self.assertRaises(Issue, operate, s, dict(action="receipt", id=c["id"], version=c["version"]))
        dy.interrupted(s, job, "登录失效", auth=True)
        self.assertEqual(dy.status(c), "queued")
        self.assertFalse(s["publishing"]["connected"])
        self.assertIsNone(dy.dispatch(s))

    def test_early_native_receipt_cannot_move_file(self):
        s, c = self.s, self.c
        at = (now()//60_000+210)*60_000
        operate(s, request(item(c, "native", at)))
        job = dy.dispatch(s)
        dy.checkpoint(s, c, job, "upload")
        dy.checkpoint(s, c, job, "commit")
        receipt = dict(status="scheduled", account=ACCOUNT, scheduledAt=at)
        self.assertRaises(Issue, dy.complete, s, c, job, receipt | dict(scheduledAt=at-60_000))
        self.assertRaises(Issue, dy.complete, s, c, job, receipt | dict(status="published", matched=True))
        dy.complete(s, c, job, receipt)
        self.assertEqual(schedule(s), [])
        self.assertRaises(Issue, operate, s, dict(action="receipt", id=c["id"], version=c["version"], confirmed=True))
        self.assertRaises(Issue, operate, s, dict(action="dyCancel", id=c["id"], version=c["version"]))
        self.assertRaises(Issue, operate, s, request(item(c)))
        self.assertEqual(c["state"], "ready")
        self.assertIsNone(dy.dispatch(s))
        with patch.object(dy, "now", return_value=at+61_000):
            self.assertEqual(dy.dispatch(s)["kind"], "lookup")

    def test_native_distant_date_waits_and_disconnect_guard(self):
        s, c = self.s, self.c
        at = (now()//60_000+17*1440)*60_000
        operate(s, request(item(c, "native", at)))
        self.assertIsNone(dy.dispatch(s))
        self.assertEqual(c["post"]["start"], at-dy.NATIVE_WINDOW)
        self.assertRaises(Issue, operate, s, dict(action="dyDisconnect", version=1))
        operate(s, dict(action="dyCancel", id=c["id"], version=c["version"]))
        previous = self.p["profile"]
        operate(s, dict(action="dyDisconnect", version=1))
        self.assertNotEqual(previous, self.p["profile"])
        self.assertFalse(self.p["connected"])

    def test_changed_form_stops_the_batch_until_released(self):
        s, c = self.s, self.c
        other = ready(s, 2)
        operate(s, request(item(c), item(other)))
        job = dy.dispatch(s)
        dy.checkpoint(s, c, job, "upload")
        dy.interrupted(s, job, "页面已变化")
        self.assertTrue(node(s, "douyin")["blocked"])
        self.assertIsNone(dy.dispatch(s))
        self.assertEqual(dy.wake_after(s), 12)
        self.assertEqual(dy.status(other), "queued")
        operate(s, dict(action="unblock", id="douyin"))
        self.assertEqual(dy.dispatch(s)["card"], other["id"])

    def test_local_time_has_priority_over_prefetch_and_must_not_be_early(self):
        s, c = self.s, self.c
        other = ready(s, 2)
        at = (now()//60_000+3)*60_000
        operate(s, request(item(c, "native", at+dy.DAY), item(other, "local", at)))
        with patch.object(dy, "now", return_value=at):
            job = dy.dispatch(s)
            self.assertEqual(job["card"], other["id"])
        self.assertRaises(Issue, dy.checkpoint, s, other, job, "upload")

    def test_paused_then_resume_native_receipt_review(self):
        s, c = self.s, self.c
        operate(s, request(item(c)))
        s["paused"] = True
        self.assertIsNone(dy.dispatch(s))
        s["paused"] = False
        job = dy.dispatch(s)
        dy.checkpoint(s, c, job, "upload")
        dy.checkpoint(s, c, job, "commit")
        node(s, "archive")["review"] = True
        res = dict(status="published", account=ACCOUNT)
        self.assertRaises(Issue, dy.complete, s, c, job, res)
        dy.complete(s, c, job, res | {"matched": True})
        self.assertEqual(c["state"], "receipt")
        self.assertFalse(schedule(s))
        operate(s, dict(action="receipt", id=c["id"], version=c["version"], confirmed=True))
        self.assertEqual(schedule(s)[0]["kind"], "archiving")

    def test_scheduling_guard_never_resends_after_ambiguous_result(self):
        s, c = self.s, self.c
        other = ready(s, 2)
        operate(s, request(item(c), item(other)))
        job = dy.dispatch(s)
        dy.checkpoint(s, c, job, "upload")
        dy.checkpoint(s, c, job, "commit")
        dy.interrupted(s, job, "超时")
        self.assertTrue(node(s, "douyin")["blocked"])
        self.assertIsNone(dy.dispatch(s))
        with patch.object(dy, "now", return_value=now()+2*dy.MINUTE):
            lookup = dy.dispatch(s)
            self.assertEqual(lookup["kind"], "lookup")
            dy.complete(s, c, lookup, dict(status="review", account=ACCOUNT))
            self.assertFalse(node(s, "douyin")["blocked"])
            self.assertEqual(dy.dispatch(s)["card"], other["id"])

    def test_long_platform_review_still_checks_at_release(self):
        s, c = self.s, self.c
        at = (now()//60_000+8*1440)*60_000
        operate(s, request(item(c, "native", at)))
        job = dy.dispatch(s)
        dy.checkpoint(s, c, job, "upload")
        dy.checkpoint(s, c, job, "commit")
        dy.complete(s, c, job, dict(account=ACCOUNT, status="uncertain"))
        self.assertTrue(node(s, "douyin")["blocked"])
        for _ in range(28):
            dy.next_check(c["post"])
        self.assertEqual(c["post"]["nextCheck"], at+dy.MINUTE)
        with patch.object(dy, "now", return_value=at+dy.MINUTE):
            lookup = dy.dispatch(s)
            self.assertEqual(lookup["kind"], "lookup")
            dy.complete(s, c, lookup, dict(account=ACCOUNT, status="published", matched=True))
        self.assertFalse(node(s, "douyin")["blocked"])
        self.assertEqual(c["state"], "receipt")


class PublishEngineTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name).resolve()
        self.calls = []
        self.f = Factory(media=DummyMedia(self.root), publisher=self.fake)
        self.f.action(dict(action="dyLogin"))
        self.wait(lambda s: s["publishing"]["connected"])
        self.f.store.change(lambda s: ready(s, 1, self.root))
        self.c = self.f.state()["cards"][0]

    def fake(self, media, settings, job, c, *, checkpoint, **kw):
        self.calls.append(job["kind"])
        if job["kind"] == "posting":
            creator.source_file(media, c)
            checkpoint("upload")
            checkpoint("commit")
            return dict(account=ACCOUNT, status="review")
        if job["kind"] == "lookup":
            return dict(account=ACCOUNT, status="published", matched=True, videoId="1234567890")
        return dict(account=ACCOUNT)

    def wait(self, test):
        until = time.monotonic()+4
        while time.monotonic() < until:
            s = self.f.state()
            if test(s):
                return s
            time.sleep(.015)
        self.fail(str(s["events"][:4]))

    def tearDown(self):
        self.wait(lambda s: not s["jobs"])
        self.f.close()
        self.temp.cleanup()

    def test_engine_publishes_only_once_then_archives_after_check(self):
        c, f = self.c, self.f
        f.action(request(item(c)))
        s = self.wait(lambda s: dy.status(s["cards"][0]) == "review")
        self.assertEqual(s["cards"][0]["state"], "ready")
        self.assertTrue((self.root/OUTPUT/c["filename"]).exists())
        self.assertRaises(Issue, f.action, request(item(c)))
        f.action(dict(action="dyLookup", id=c["id"], version=s["cards"][0]["version"]))
        self.wait(lambda s: s["cards"][0]["state"] == "published")
        self.assertEqual(self.calls, ["login", "posting", "lookup"])
        self.assertFalse((self.root/OUTPUT/c["filename"]).exists())
        self.assertEqual(digest(self.root/ARCHIVE/c["filename"]), c["hash"])

    def test_corrupt_file_and_batch_rollback(self):
        self.assertRaises(Issue, self.f.action, request(item(self.c), item(self.c)))
        self.assertNotIn("post", self.f.state()["cards"][0])
        with (self.root/OUTPUT/self.c["filename"]).open("ab") as f:
            f.write(b"other")
        self.f.action(request(item(self.c)))
        s = self.wait(lambda s: dy.status(s["cards"][0]) == "error")
        self.assertIn("原片已变化", s["cards"][0]["post"]["error"])
        self.assertEqual(s["cards"][0]["state"], "ready")

    def test_interrupted_after_commit_never_resubmits_on_restart(self):
        self.f.close()
        m = DummyMedia(self.root)
        offline = Factory(media=m, run=False, publisher=self.fake)
        def interruption(s):
            c = s["cards"][0]
            operate(s, request(item(c)))
            job = dy.dispatch(s)
            for stage in ("upload", "commit"):
                dy.checkpoint(s, c, job, stage)
        offline.store.change(interruption)
        offline.store.close()
        self.f = Factory(media=m, publisher=self.fake)
        self.assertEqual(dy.status(self.f.state()["cards"][0]), "uncertain")
        self.assertEqual(self.calls, ["login"])

    def test_network_failure_after_submit_never_becomes_retry(self):
        def timeout(*args, **kwargs):
            self.fake(*args, **kwargs)
            raise Issue("网络断开")
        self.f.publisher = timeout
        self.f.action(request(item(self.c)))
        c = self.wait(lambda s: dy.status(s["cards"][0]) == "uncertain")["cards"][0]
        self.assertRaises(Issue, self.f.action, request(item(c)))
        self.assertEqual(self.calls.count("posting"), 1)
        self.f.action(dict(action="dyRelease", id=c["id"], version=c["version"], account=ACCOUNT, notPosted=True))
        self.assertEqual(dy.status(self.f.state()["cards"][0]), "cancelled")


if __name__ == "__main__":
    unittest.main()
