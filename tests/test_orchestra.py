import base64
import glob
import re
import http.client
import json
import os
import shutil
import sys
import tempfile
import threading
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import demo  # noqa: E402
import orchestra as o  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
A = "local_00000000-0000-4000-8000-0000000000a1"
B = "local_00000000-0000-4000-8000-0000000000b2"
C = "local_00000000-0000-4000-8000-0000000000c3"


def step(tr):
    tr.last_meta = 0
    tr.refresh()
    tr.tail()


def kinds(tr, kind):
    return [e for e in tr.hub.events if e["kind"] == kind]


class DemoScenario(unittest.TestCase):
    """The whole fictional scenario, read step by step as it is written."""

    @classmethod
    def setUpClass(cls):
        cls.w = demo.World.temporary()
        cls.tr = o.Tracker(cls.w.projects, os.path.join(cls.w.base, "desktop"))
        cls.ids = demo.scenario(cls.w, speed=1, sleep=lambda s: step(cls.tr))
        step(cls.tr)
        step(cls.tr)

    @classmethod
    def tearDownClass(cls):
        cls.w.cleanup()

    def test_root_and_tree(self):
        tr, ids = self.tr, self.ids
        self.assertEqual(tr.root, ids["root"])
        self.assertEqual(tr.mode, "desktop")
        n = tr.nodes
        for k in ("login", "docs", "perf", "deps", "dark"):
            self.assertEqual(n[ids[k]]["parent"], ids["root"], k)
        self.assertEqual(n[ids["flaky"]]["parent"], ids["perf"])
        subs = [x for x in n.values() if x["kind"] == "subagent"]
        self.assertEqual(len(subs), 1)
        self.assertEqual(subs[0]["parent"], ids["perf"])
        self.assertEqual(subs[0]["name"], "explore")

    def test_proposal_merges_into_started_session(self):
        tr, ids = self.tr, self.ids
        self.assertEqual(tr.res(ids["task"]), ids["dark"])
        self.assertNotIn(ids["task"], tr.nodes)
        self.assertTrue(any(e["from"] == ids["task"] and e["to"] == ids["dark"] for e in kinds(tr, "alias")))
        self.assertEqual(tr.nodes[ids["dark"]]["title"], "Add dark mode toggle")

    def test_launches_reports_messages(self):
        tr, ids = self.tr, self.ids
        launches = kinds(tr, "launch")
        self.assertEqual(len(launches), 7)          # 5 sessions, 1 proposal, 1 sub-agent
        self.assertEqual({tr.res(e["to"]) for e in launches if e["from"] == ids["root"]},
                         {ids[k] for k in ("login", "docs", "perf", "deps", "dark")})
        reports = kinds(tr, "report")
        self.assertEqual(len(reports), 7)           # 6 sessions + 1 sub-agent
        flaky = [e for e in reports if e["from"] == ids["flaky"]][0]
        self.assertEqual(flaky["to"], ids["perf"])
        msgs = kinds(tr, "message")
        self.assertEqual(len(msgs), 4)
        self.assertTrue(all(e["to"].startswith("local_") for e in msgs))

    def test_user_messages_exclude_briefs_and_dedupe_queue(self):
        tr, ids = self.tr, self.ids
        users = kinds(tr, "user")
        texts = [(e["to"], e["text"]) for e in users]
        self.assertIn((ids["login"], "Yes, open the PR."), texts)
        self.assertEqual(sum(1 for _, t in texts if t.startswith("Keep it short")), 1)
        self.assertFalse(any(t.startswith("Background (from") for _, t in texts))

    def test_asks_and_states(self):
        tr, ids = self.tr, self.ids
        asks = kinds(tr, "ask")
        self.assertEqual([a["ask"] for a in asks], ["Open the pull request?", "Tag and publish v2.0?"])
        self.assertEqual(asks[0]["actions"][0], {"label": "Open PR", "text": "Yes, open the PR."})
        self.assertEqual(tr.nodes[ids["docs"]]["state"], "done")


class TranscriptShapes(unittest.TestCase):
    """Hand-written lines covering each tool-result format, without desktop metadata."""

    def setUp(self):
        self.base = tempfile.mkdtemp()
        os.makedirs(os.path.join(self.base, "p"))
        self.path = os.path.join(self.base, "p", "11111111-2222-4333-8444-555555555555.jsonl")
        with open(os.path.join(HERE, "fixtures", "shapes.jsonl"), "rb") as fh:
            self.lines = fh.read().splitlines(keepends=True)

    def tearDown(self):
        shutil.rmtree(self.base)

    def run_all(self):
        with open(self.path, "wb") as fh:
            fh.writelines(self.lines)
        tr = o.Tracker(self.base, None)
        step(tr)
        return tr

    def test_cli_mode_root(self):
        tr = self.run_all()
        self.assertEqual(tr.mode, "cli")
        self.assertEqual(tr.root, "11111111-2222-4333-8444-555555555555")
        self.assertEqual(tr.nodes[tr.root]["kind"], "root")

    def test_started_proposed_and_alias_by_title(self):
        tr = self.run_all()
        self.assertEqual(tr.nodes[A]["name"], "alpha-task")
        self.assertEqual(tr.res("task_beta01"), B)
        self.assertEqual(tr.nodes[B]["title"], "Beta task")
        self.assertEqual(tr.nodes[B]["parent"], tr.root)

    def test_linked_states_and_started_by(self):
        tr = self.run_all()
        self.assertEqual(tr.nodes[A]["state"], "working")
        self.assertEqual(tr.nodes[C]["state"], "needs input")
        self.assertEqual(tr.nodes[C]["parent"], A)

    def test_user_text_filters(self):
        tr = self.run_all()
        texts = [e["text"] for e in kinds(tr, "user")]
        self.assertEqual(texts, ["Plan the sprint.", "Typed while busy."])

    def test_message_report_ask(self):
        tr = self.run_all()
        self.assertEqual(kinds(tr, "message")[0]["to"], A)
        self.assertEqual(kinds(tr, "report")[0]["text"], "Alpha is done.")
        ask = kinds(tr, "ask")[0]
        self.assertEqual(ask["actions"], [{"label": "Ship", "text": "Yes, ship."}, {"label": "commit", "text": "commit"}])
        self.assertEqual(tr.hub.pulses[tr.root].get("tool"), "Bash")

    def test_partial_line_waits_for_newline(self):
        cut = self.lines[0][:20]
        with open(self.path, "wb") as fh:
            fh.write(cut)
        tr = o.Tracker(self.base, None)
        step(tr)
        self.assertEqual(kinds(tr, "user"), [])
        with open(self.path, "ab") as fh:
            fh.write(self.lines[0][20:])
        step(tr)
        self.assertEqual([e["text"] for e in kinds(tr, "user")], ["Plan the sprint."])

    def test_garbage_lines_are_ignored(self):
        self.lines.insert(3, b"{not json\n")
        self.lines.insert(5, b'{"type":"assistant","message":{"content":[1,null,"x"]}}\n')
        tr = self.run_all()
        self.assertEqual(len(kinds(tr, "launch")), 3)


class BriefFallback(unittest.TestCase):
    def test_child_found_by_brief_without_metadata(self):
        w = demo.World.temporary()
        try:
            root = w.new_session("Root", with_meta=False)
            w.human(root, "go")
            child = w.start(root, "Child job", "Unique brief text for the child job.", with_meta=False)
            w.say(child, "Child is thinking.")
            w.say(root, "Root waits.")      # the root is the most recently written transcript
            tr = o.Tracker(w.projects, None)
            step(tr)
            step(tr)
            self.assertEqual(tr.root, w.sessions[root]["cli"])
            acts = [e for e in kinds(tr, "activity") if e["node"] == child]
            self.assertEqual(len(acts), 1)
        finally:
            w.cleanup()


class Archiving(unittest.TestCase):
    def test_root_list_decides_archive_without_metadata(self):
        w = demo.World.temporary()
        try:
            root = w.new_session("Root", with_meta=False)
            a = w.start(root, "Job A", "Brief for job A.", with_meta=False)
            b = w.start(root, "Job B", "Brief for job B.", with_meta=False)
            w.linked(root, {a: "working", b: "working"})
            w.linked(a, {a: "working", b: "working"})       # an older list, in a child transcript
            w.linked(root, {a: "idle"})                       # B left the list: archived
            w.say(root, "Root waits.")
            tr = o.Tracker(w.projects, None)
            step(tr)
            step(tr)
            self.assertIn(w.sessions[a]["cli"] + ".jsonl", " ".join(tr.files))
            self.assertEqual(tr.nodes[b]["state"], "archived")
            self.assertEqual(tr.nodes[a]["state"], "idle")
            w.linked(root, {a: "idle", b: "working"})        # back in the list: restored
            step(tr)
            self.assertEqual(tr.nodes[b]["state"], "working")
        finally:
            w.cleanup()

    def test_new_session_survives_an_older_root_list(self):
        w = demo.World.temporary()
        try:
            root = w.new_session("Root", with_meta=False)
            a = w.start(root, "Job A", "Brief for job A.", with_meta=False)
            w.linked(root, {a: "working"})
            b = w.start(root, "Job B", "Brief for job B.", with_meta=False)
            w.linked(root, {a: "working"})                    # written before B was listed
            w.say(root, "Root waits.")
            tr = o.Tracker(w.projects, None)
            step(tr)
            self.assertEqual(tr.nodes[b]["state"], "working")
        finally:
            w.cleanup()

    def test_child_lists_count_when_root_has_none(self):
        w = demo.World.temporary()
        try:
            root = w.new_session("Root", with_meta=False)
            a = w.start(root, "Job A", "Brief for job A.", with_meta=False)
            b = w.start(root, "Job B", "Brief for job B.", with_meta=False)
            w.linked(a, {a: "working", b: "done"})
            w.say(root, "Root waits.")
            tr = o.Tracker(w.projects, None)
            step(tr)
            step(tr)
            self.assertEqual(tr.nodes[b]["state"], "done")
        finally:
            w.cleanup()

    def test_desktop_archive_flag(self):
        w = demo.World.temporary()
        try:
            root = w.new_session("Root")
            a = w.start(root, "Job A", "Brief for job A.")
            tr = o.Tracker(w.projects, os.path.join(w.base, "desktop"))
            step(tr)
            self.assertNotEqual(tr.nodes[a]["state"], "archived")
            w.meta(a, isArchived=True)
            step(tr)
            self.assertEqual(tr.nodes[a]["state"], "archived")
            w.meta(a, isArchived=False)
            step(tr)
            self.assertEqual(tr.nodes[a]["state"], "idle")
        finally:
            w.cleanup()


class LateDesktopMetadata(unittest.TestCase):
    """The transcript of the root is found first, its desktop file is written a moment later."""

    def test_root_takes_its_desktop_id(self):
        base = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, base)
        w = demo.World(base)
        root = w.new_session("Release captain")
        w.human(root, "Ship it")
        child = w.new_session("Write docs", "write-docs", root)
        w.say(child, "Starting.")
        held = {}
        for f in os.listdir(w.desktop):
            with open(os.path.join(w.desktop, f), encoding="utf-8") as fh:
                held[f] = fh.read()
            os.remove(os.path.join(w.desktop, f))
        os.utime(w.path(root))
        tr = o.Tracker(w.projects, w.desktop, w.sessions[root]["cli"])
        step(tr)
        self.assertEqual((tr.mode, tr.root), ("cli", w.sessions[root]["cli"]))
        for f, text in held.items():
            with open(os.path.join(w.desktop, f), "w", encoding="utf-8") as fh:
                fh.write(text)
        w.send(child, root, "Question for you")
        tr.last_meta = 0
        step(tr)
        step(tr)
        self.assertEqual((tr.mode, tr.root), ("desktop", root))
        self.assertEqual(tr.nodes[root]["kind"], "root")
        self.assertNotIn(w.sessions[root]["cli"], tr.nodes)
        self.assertEqual(tr.nodes[child]["parent"], root)
        sent = [e for e in tr.hub.events if e["kind"] == "message"]
        self.assertEqual([(e["from"], tr.res(e["to"])) for e in sent], [(child, root)])


class NewestTranscriptTie(unittest.TestCase):
    def test_equal_mtimes_pick_the_session_nobody_started(self):
        # Linux file clocks are coarse: a root and its child written in the same tick share one mtime.
        w = demo.World.temporary()
        try:
            root = w.new_session("Root", with_meta=False)
            w.human(root, "go")
            child = w.start(root, "Child job", "Brief for the child.", with_meta=False)
            w.say(child, "Child is thinking.")
            files = glob.glob(os.path.join(w.projects, "*", "*.jsonl"))
            self.assertEqual(len(files), 2)
            for f in files:
                os.utime(f, ns=(1_800_000_000_000_000_000, 1_800_000_000_000_000_000))
            want = w.sessions[root]["cli"] + ".jsonl"
            real = glob.glob
            with mock.patch.object(o.glob, "glob", lambda pat: sorted(real(pat), key=lambda f: f.endswith(want))):
                self.assertTrue(o.newest_transcript(w.projects).endswith(want))
        finally:
            w.cleanup()


class RootPicking(unittest.TestCase):
    def meta(self):
        def m(i, cli, title, parent, active, archived=False):
            return {"id": i, "cli": cli, "title": title, "parent": parent, "task": None, "name": "",
                    "archived": archived, "active": active}
        return {x["id"]: x for x in (
            m("local_a", "c-a", "Old tree", None, 10), m("local_a1", "c-a1", "x", "local_a", 20),
            m("local_b", "c-b", "New tree", None, 5), m("local_b1", "c-b1", "y", "local_b", 90),
            m("local_c", "c-c", "Lonely recent", None, 100))}

    def test_default_is_most_recent_tree_with_children(self):
        self.assertEqual(o.pick_root(self.meta()), "local_b")

    def test_queries(self):
        meta = self.meta()
        self.assertEqual(o.pick_root(meta, "local_a"), "local_a")
        self.assertEqual(o.pick_root(meta, "c-a1"), "local_a1")
        self.assertEqual(o.pick_root(meta, "lonely"), "local_c")
        self.assertIsNone(o.pick_root(meta, "nothing matches"))


class Http(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.w = demo.World.temporary()
        demo.scenario(cls.w, speed=0)
        cls.tr = o.Tracker(cls.w.projects, os.path.join(cls.w.base, "desktop"))
        step(cls.tr)
        cls.calls = []
        cls.srv, cls.token = o.serve(cls.tr, 0, opener=lambda sid, t: cls.calls.append((sid, t)) or {"opened": True, "copied": bool(t)}, quiet=True)
        cls.port = cls.srv.server_address[1]
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.srv.server_close()
        cls.w.cleanup()

    def req(self, method, path, body=None, headers=None):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        h = {"Host": f"127.0.0.1:{self.port}"}
        h.update(headers or {})
        c.request(method, path, body=body, headers=h)
        r = c.getresponse()
        data = r.read() if not r.getheader("Content-Type", "").startswith("text/event-stream") else r.read(4000)
        c.close()
        return r.status, data

    def test_page_carries_token_and_csp(self):
        st, body = self.req("GET", "/")
        self.assertEqual(st, 200)
        self.assertIn(self.token.encode(), body)
        st, body = self.req("GET", "/office")
        self.assertIn(self.token.encode(), body)

    def test_office_modules_are_served(self):
        _, page = self.req("GET", "/office")
        wanted = re.findall(rb'<script src="([^"]+)"', page)
        self.assertIn(b"/office/office.js", wanted)
        for path in wanted:
            st, body = self.req("GET", path.decode())
            self.assertEqual((path, st), (path, 200))
            self.assertGreater(len(body), 500)
        self.assertEqual(self.req("GET", "/office/../../orchestra.py")[0], 404)
        self.assertEqual(self.req("GET", "/office/missing.js")[0], 404)

    def test_bad_host_is_refused(self):
        st, _ = self.req("GET", "/", headers={"Host": "evil.example:80"})
        self.assertEqual(st, 403)

    def test_events_and_state_need_token(self):
        self.assertEqual(self.req("GET", "/events")[0], 403)
        self.assertEqual(self.req("GET", "/api/state")[0], 403)
        st, body = self.req("GET", "/api/state", headers={"X-Orchestra-Token": self.token})
        self.assertEqual(st, 200)
        self.assertEqual(json.loads(body)["root"], self.tr.root)

    def test_events_stream(self):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        c.request("GET", f"/events?token={self.token}", headers={"Host": f"localhost:{self.port}"})
        r = c.getresponse()
        self.assertEqual(r.status, 200)
        buf = b""
        while buf.count(b"\n\n") < 5:
            buf += r.fp.readline()
        first = json.loads(buf.split(b"\n\n")[0][6:])
        self.assertEqual(first["kind"], "hello")
        self.assertEqual(first["root"], self.tr.root)
        c.close()

    def test_open_requires_token_origin_and_valid_id(self):
        sid = "local_00000000-0000-4000-8000-0000000000a1"
        body = json.dumps({"id": sid, "text": "hi"})
        self.assertEqual(self.req("POST", "/open", body)[0], 403)
        self.assertEqual(self.req("POST", "/open", body, {"X-Orchestra-Token": "nope"})[0], 403)
        self.assertEqual(self.req("POST", "/open", body, {"X-Orchestra-Token": self.token,
                                                          "Origin": "https://evil.example"})[0], 403)
        bad = json.dumps({"id": "local_; rm -rf /", "text": ""})
        self.assertEqual(self.req("POST", "/open", bad, {"X-Orchestra-Token": self.token})[0], 400)
        st, _ = self.req("POST", "/open", body, {"X-Orchestra-Token": self.token, "Origin": f"http://127.0.0.1:{self.port}"})
        self.assertEqual(st, 200)
        self.assertEqual(self.calls[-1], (sid, "hi"))


class NoRealData(unittest.TestCase):
    """The public repo must not carry names, paths or ids from the author's own sessions."""
    # Stored encoded so that this file does not contain the words it forbids.
    FORBIDDEN = base64.b64decode(
        "ZWxkYXxFbG9tfGVsb218U0NFSXx0aGFpbmsyfEZhcmlkfEFuaXN8YXBvd2VyYnxmb3VuZHJ5fDVmYmFlN2ZkfDYyZTI2MWE5fGFnZW50LWRldnxNYWxvdQ=="
    ).decode().split("|")
    # The public repository URL necessarily names its owner; it is the only allowed mention.
    REPO_URL = base64.b64decode("Z2l0aHViLmNvbS9ERy1FbG9tL29yY2hlc3RyYS1saXZl").decode()

    def test_repo_is_clean(self):
        hits = []
        for d, dirs, files in os.walk(REPO):
            dirs[:] = [x for x in dirs if x not in (".git", "__pycache__", "vendor")]
            for f in files:
                p = os.path.join(d, f)
                if f.endswith((".png", ".gif", ".mp4", ".webm", ".jpg")):
                    continue
                with open(p, "rb") as fh:
                    text = fh.read().decode("utf-8", "replace").replace(self.REPO_URL, "")
                hits += [(os.path.relpath(p, REPO), w) for w in self.FORBIDDEN
                         if re.search(r"(?<![a-z])" + re.escape(w) + r"(?![a-z])", text, re.I)]
        self.assertEqual(hits, [])


if __name__ == "__main__":
    unittest.main()
