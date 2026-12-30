"""Exercise real account ownership, archive moves, interruption and migration without platform access."""
import copy
import json
import tempfile
import threading
import time
import unittest
from pathlib import Path

from support import runtime
from factory import accounts, creator, publishing as dy
from factory.agents import Issue
from factory.control import operate
from factory.engine import Factory
from factory.graph import create, install_douyin, node, now, schedule
from factory.media import ARCHIVE, OUTPUT, digest
from test_factory import DummyMedia
from test_publishing import config, item, ready, request, ACCOUNT


def action(s, name, **data):
    return operate(s, dict(action=name, accountId=s["accountId"]) | data)


def second(s, name="another"):
    action(s, "dyAdd", alias="分号")
    action(s, "dyLogin")
    dy.complete(s, None, s["jobs"]["douyin"], {"account": name})
    return s["publishing"]


def post(s, c, p):
    action(s, "dyQueue", items=[item(c)], account=p["account"], confirmed=True)


class MultiAccountTests(unittest.TestCase):
    def setUp(self):
        self.s = s = create()
        self.a = s["publishing"]
        self.a.update(account=ACCOUNT, connected=True)
        self.c = ready(s, 1)
        self.b = second(s)

    def test_independent_settings_and_slots_and_stale_window(self):
        s, a, b = self.s, self.a, self.b
        operate(s, config(s) | dict(accountId=b["id"], alias="夜场", account=b["account"]))
        self.assertFalse(a["auto"])
        self.assertTrue(b["auto"])
        self.assertEqual(a["slots"], ["19:30"])
        action(s, "dySelect", target=a["id"])
        self.assertRaises(Issue, operate, s, config(s) | dict(accountId=b["id"]))
        self.assertRaises(Issue, operate, s, request(item(self.c)))
        operate(s, config(s) | dict(accountId=a["id"]))
        c = ready(s, 2)
        dy.new_output(s, c)
        self.assertEqual(len(c["posts"]), 2)
        self.assertEqual(accounts.post(c, a)["when"], accounts.post(c, b)["when"])
        operate(s, config(s, False) | dict(accountId=a["id"]))
        self.assertEqual(accounts.post(c, a)["status"], "cancelled")
        self.assertEqual(accounts.post(c, b)["status"], "queued")
        self.assertRaises(Issue, action, s, "dyCancel", id=c["id"], version=c["version"])

    def test_two_simultaneous_submissions_account_switch_one_uncertain(self):
        s, c, a, b = self.s, self.c, self.a, self.b
        post(s, c, b)
        action(s, "dySelect", target=a["id"])
        post(s, c, a)
        dy.dispatch_all(s)
        self.assertEqual(len(s["jobs"]), 2)
        ja, jb = (s["jobs"][accounts.slot(s, p["id"])] for p in (a, b))
        self.assertNotEqual(ja["profile"], jb["profile"])
        action(s, "dySelect", target=b["id"])
        self.assertIs(s["jobs"]["douyin"], jb)
        for j in (ja, jb):
            dy.checkpoint(s, c, j, "upload")
            dy.checkpoint(s, c, j, "commit")
        self.assertRaises(Issue, dy.complete, s, c, ja, dict(account=b["account"], status="review"))
        dy.complete(s, c, ja, dict(account=ACCOUNT, status="published", matched=True))
        self.assertEqual(schedule(s), [])
        dy.interrupted(s, jb, "网络中断")
        self.assertEqual(dy.status(c), "uncertain")
        self.assertTrue(b["blocked"])
        self.assertFalse(a["blocked"])
        self.assertEqual(accounts.post(c, a)["status"], "published")
        self.assertEqual(schedule(s)[0]["kind"], "archiving")
        action(s, "dySelect", target=a["id"])
        self.assertFalse(node(s, "douyin")["blocked"])
        self.assertEqual(dy.status(c), "published")

    def test_removed_account_requires_fresh_login_and_only_recovers_own_receipts(self):
        s, c, b = self.s, self.c, self.b
        profile = b["profile"]
        action(s, "receipt", id=c["id"], version=c["version"], confirmed=True)
        self.assertRaises(Issue, action, s, "dyRemove", version=b["version"])
        action(s, "dyRemove", version=b["version"], confirmed=True)
        self.assertEqual(len(accounts.active(s)), 1)
        self.assertNotIn("post", c)
        recovered = second(s)
        self.assertNotEqual(profile, recovered["profile"])
        self.assertEqual(b["id"], recovered["id"])
        self.assertEqual(dy.status(c), "published")
        self.assertFalse(b["auto"])
        action(s, "dyAdd")
        action(s, "dyLogin")
        self.assertRaises(Issue, dy.complete, s, None, s["jobs"]["douyin"], {"account": ACCOUNT})

    def test_pause_or_delete_only_own_account(self):
        s, c, a, b = self.s, self.c, self.a, self.b
        post(s, c, b)
        self.assertRaises(Issue, action, s, "dyRemove", version=b["version"], confirmed=True)
        action(s, "dySelect", target=a["id"])
        action(s, "dyManage")
        self.assertEqual(dy.dispatch(s)["accountId"], b["id"])
        self.assertEqual(len(s["jobs"]), 2)
        self.assertRaises(Issue, action, s, "dyRemove", version=a["version"], confirmed=True)

    def test_legacy_snapshot_retains_profile_plan_and_settings(self):
        s = create()
        p = s["publishing"]
        p.update(account=ACCOUNT, connected=True)
        c = ready(s, 1)
        operate(s, request(item(c, "native", (now()//60000 + 1500)*60000)))
        old = copy.deepcopy(c["post"])
        for key in ("accounts", "accountId"):
            del s[key]
        for key in ("auto", "id", "alias", "blocked"):
            del p[key]
        del c["posts"]
        install_douyin(s)
        self.assertEqual(s["publishing"]["profile"], p["profile"])
        saved = json.loads(json.dumps(accounts.snapshot(s)))
        self.assertNotIn("post", saved["cards"][0])
        accounts.install(saved)
        self.assertEqual(saved["cards"][0]["post"], old)
        self.assertEqual(saved, s)

    def test_receipt_must_target_an_account(self):
        s, c = self.s, self.c
        req = dict(action="published", sha256=c["hash"], filename=c["filename"])
        self.assertRaises(Issue, operate, s, req)
        operate(s, req | dict(account=ACCOUNT))
        self.assertNotIn("post", c)
        self.assertEqual(accounts.post(c, self.a)["status"], "published")


class RealStoreTests(unittest.TestCase):
    def test_real_archived_file_reused_with_account_bound_after_switch_and_restart(self):
        entered, release = threading.Event(), threading.Event()
        paths = []

        def publisher(media, p, task, c, *, checkpoint, **kw):
            self.assertEqual(task["profile"], p["profile"])
            paths.append(creator.source_file(media, c))
            checkpoint("upload")
            entered.set()
            release.wait(4)
            checkpoint("commit")
            return dict(account=p["account"], status="published", matched=True)

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            f = Factory(media=DummyMedia(root), publisher=publisher)
            def wait(test):
                limit = time.monotonic() + 5
                while time.monotonic() < limit:
                    if test(f.state()):
                        return
                    time.sleep(.01)
                self.fail(str(f.state()["events"][:3]))
            try:
                def prepare(s):
                    ready(s, 1, root)
                    s["publishing"].update(account=ACCOUNT, connected=True)
                    second(s)
                f.store.change(prepare)
                a, b = accounts.active(f.state())
                c = f.state()["cards"][0]
                f.action(request(item(c)) | dict(accountId=b["id"], account=b["account"]))
                self.assertTrue(entered.wait(3))
                f.action(dict(action="dySelect", accountId=b["id"], target=a["id"]))
                release.set()
                wait(lambda s: s["cards"][0]["state"] == "published")
                self.assertNotIn("post", f.state()["cards"][0])
                f.close()
                f = Factory(media=DummyMedia(root), publisher=publisher)
                f.action(request(item(f.state()["cards"][0])) | dict(accountId=a["id"]))
                wait(lambda s: dy.status(s["cards"][0]) == "published" and not s["jobs"])
                self.assertEqual([x.parent.name for x in paths], [OUTPUT, ARCHIVE])
                self.assertEqual(len(f.state()["cards"][0]["posts"]), 2)
                self.assertEqual(digest(paths[-1]), c["hash"])
            finally:
                release.set()
                f.close()
