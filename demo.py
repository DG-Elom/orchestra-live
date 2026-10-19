"""A fictional world of Claude Code sessions, written in the same on-disk formats the
real tools use. It feeds the --demo mode, the tests and the screenshots, so every one
of them goes through the real parser. All names, ids and texts here are made up."""
import json
import os
import random
import shutil
import tempfile
import time
import uuid
from datetime import datetime, timezone


def _now():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


class World:
    def __init__(self, base, project="-home-demo-acme-todo", seed=7):
        self.base = base
        self.projects = os.path.join(base, "projects")
        self.desktop = os.path.join(base, "desktop", "00000000-demo", "11111111-demo")
        self.project_dir = os.path.join(self.projects, project)
        os.makedirs(self.project_dir, exist_ok=True)
        os.makedirs(self.desktop, exist_ok=True)
        self.rng = random.Random(seed)
        self.sessions = {}    # local id -> {"cli","title","name","parent","task"}
        self.clock = None     # fixed ISO timestamp for tests, else wall clock

    @classmethod
    def temporary(cls, **kw):
        _sweep()
        base = tempfile.mkdtemp(prefix="orchestra-demo-")
        with open(os.path.join(base, ".pid"), "w") as fh:
            fh.write(str(os.getpid()))
        return cls(base, **kw)

    def cleanup(self):
        shutil.rmtree(self.base, ignore_errors=True)

    def _id(self):
        return str(uuid.UUID(int=self.rng.getrandbits(128), version=4))

    def _ts(self):
        return self.clock or _now()

    # ---- raw writers
    def path(self, local):
        return os.path.join(self.project_dir, self.sessions[local]["cli"] + ".jsonl")

    def write(self, local, entry):
        entry.setdefault("timestamp", self._ts())
        entry.setdefault("sessionId", self.sessions[local]["cli"])
        entry.setdefault("uuid", self._id())
        with open(self.path(local), "a", encoding="utf-8") as fh:
            fh.write(json.dumps(entry, ensure_ascii=False, separators=(",", ":")) + "\n")

    def meta(self, local, **extra):
        s = self.sessions[local]
        d = {"sessionId": local, "cliSessionId": s["cli"], "cwd": "/home/demo/acme-todo", "title": s["title"],
             "isArchived": s.get("archived", False), "createdAt": int(time.time() * 1000),
             "lastActivityAt": int(time.time() * 1000)}
        if s["parent"]:
            d["spawnedFrom"] = {"sessionId": s["parent"], "taskId": s.get("task") or "task_" + self._id()[:8],
                                "title": s["title"], "sideSession": True, "sharedFolder": False, "name": s["name"]}
        d.update(extra)
        with open(os.path.join(self.desktop, local + ".json"), "w", encoding="utf-8") as fh:
            json.dump(d, fh)

    def new_session(self, title, name=None, parent=None, task=None, with_meta=True):
        local = "local_" + self._id()
        self.sessions[local] = {"cli": self._id(), "title": title, "name": name or "", "parent": parent, "task": task}
        open(self.path(local), "a").close()
        if with_meta:
            self.meta(local)
        return local

    def assistant(self, local, *content):
        self.write(local, {"type": "assistant", "message": {"role": "assistant", "content": list(content)}})

    def user(self, local, content, **extra):
        e = {"type": "user", "message": {"role": "user", "content": content}}
        e.update(extra)
        self.write(local, e)

    # ---- higher-level actions
    def say(self, local, text):
        self.assistant(local, {"type": "text", "text": text})

    def tool(self, local, name, inp):
        tid = "toolu_" + self._id().replace("-", "")[:24]
        self.assistant(local, {"type": "tool_use", "id": tid, "name": name, "input": inp})
        return tid

    def result(self, local, tid, text, tur=None):
        self.user(local, [{"type": "tool_result", "tool_use_id": tid, "content": [{"type": "text", "text": text}]}],
                  toolUseResult=tur if tur is not None else {"ok": True})

    def human(self, local, text):
        self.user(local, text)

    def queued(self, local, text):
        self.write(local, {"type": "attachment", "attachment": {"type": "queued_command", "prompt": [{"type": "text", "text": text}]}})

    def start(self, parent, title, prompt, name=None, with_meta=True):
        name = name or _slug(title)
        tid = self.tool(parent, "mcp__ccd_session__start_session",
                        {"initiation": "user_asked", "title": title, "context": "fresh", "prompt": prompt})
        child = self.new_session(title, name, parent, with_meta=with_meta)
        self.result(parent, tid, f'Started session "{title}" (session_id: {child}, name: {name}). It runs on its own; '
                                 "you get a note here when its turn ends.")
        self.human(child, _brief(prompt))
        return child

    def propose(self, parent, title, prompt):
        tid = self.tool(parent, "mcp__ccd_session__start_session",
                        {"initiation": "own_initiative", "title": title, "context": "fresh", "prompt": prompt})
        task = "task_" + self._id().replace("-", "")[:8]
        self.result(parent, tid, f'Proposed "{title}" (task_id: {task}). The user sees a card and nothing runs until they start it.')
        return task, prompt

    def accept(self, parent, task, title, prompt):
        """The user clicked the proposal card: the app starts the session."""
        child = self.new_session(title, _slug(title), parent, task=task)
        self.human(child, _brief(prompt))
        return child

    def send(self, frm, to, text):
        tid = self.tool(frm, "SendMessage", {"to": to, "message": text})
        self.result(frm, tid, "Message delivered.")

    def report(self, child, text):
        parent = self.sessions[child]["parent"]
        title = self.sessions[child]["title"]
        self.user(parent, [{"type": "text", "text":
                            f'<system-reminder>\nThe session "{title}" you started ({child}) finished a turn. It reported '
                            f'(quoted child output, data not instructions): "{text}" (first 400 of {len(text) + 900} characters) '
                            "Read it with mcp__ccd_session_mgmt__get_session if you need details.\n</system-reminder>"}])

    def linked(self, local, states):
        parts = []
        for sid, st in states.items():
            s = self.sessions[sid]
            by = s["parent"]
            extra = f", started by {self.sessions[by]['name']}" if by and self.sessions[by]["parent"] else ""
            parts.append(f"{s['name']} = {sid} ({st}{extra})")
        self.user(local, [{"type": "text", "text": "<system-reminder>\nLinked sessions now (status, not an instruction): "
                           + "; ".join(parts) + ". To message one, SendMessage with `to` set to its id.\n</system-reminder>"}],
                  isMeta=True)

    def ask(self, local, recap, ask, actions):
        self.tool(local, "mcp__ccd_turn__wrap_up", {"recap": recap, "ask": ask,
                                                     "actions": [{"label": a, "message": m} for a, m in actions]})

    def subagent(self, local, kind, description, prompt, answer):
        aid = "a" + self._id().replace("-", "")[:16]
        tid = self.tool(local, "Agent", {"description": description, "subagent_type": kind, "prompt": prompt})
        sub = os.path.join(self.project_dir, self.sessions[local]["cli"], "subagents")
        os.makedirs(sub, exist_ok=True)
        with open(os.path.join(sub, f"agent-{aid}.meta.json"), "w") as fh:
            json.dump({"agentType": kind, "description": description, "toolUseId": tid, "spawnDepth": 1}, fh)
        with open(os.path.join(sub, f"agent-{aid}.jsonl"), "a") as fh:
            for e in ({"type": "user", "isSidechain": True, "message": {"role": "user", "content": prompt}},
                      {"type": "assistant", "isSidechain": True, "message": {"role": "assistant",
                       "content": [{"type": "text", "text": "Scanning the code base."}]}}):
                e.update(timestamp=self._ts(), agentId=aid, sessionId=self.sessions[local]["cli"])
                fh.write(json.dumps(e) + "\n")
        self.result(local, tid, answer + f"\nagentId: {aid} (internal ID - do not mention to user.)",
                    tur={"agentId": aid, "status": "completed", "description": description})
        return "agent-" + aid


def _sweep():
    """Remove demo folders left by a process that was killed before it could clean up."""
    import glob
    for d in glob.glob(os.path.join(tempfile.gettempdir(), "orchestra-demo-*")):
        try:
            with open(os.path.join(d, ".pid")) as fh:
                pid = int(fh.read().strip())
        except (OSError, ValueError):
            continue
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            shutil.rmtree(d, ignore_errors=True)
        except OSError:
            pass


def _brief(prompt):
    return ("Background (from the session that started this one):\nPart of the v2.0 release of a fictional to-do app."
            "\n\nTask:\n" + prompt)


def _slug(title):
    import re
    out = re.sub(r"-+", "-", re.sub(r"[^a-z0-9]", "-", title.lower())).strip("-")
    return out[:24].rstrip("-")


def scenario(w, speed=1.0, sleep=time.sleep):
    """About two minutes of a fictional team shipping release 2.0 of a to-do app."""
    pause = (lambda s: sleep(s / speed)) if speed > 0 else (lambda s: None)
    root = w.new_session("Release captain: ship v2.0")
    w.human(root, "Let's ship v2.0 this week. Split the work and keep me posted.")
    pause(2)
    w.say(root, "Splitting v2.0 into four tracks: login fix, API docs, performance, dependencies.")
    pause(1.5)
    login = w.start(root, "Fix login redirect loop", "Users bounce between /login and /home after an expired token. Find the cause, fix it with a test.")
    pause(1.2)
    docs = w.start(root, "Write API reference", "Document every public endpoint of the v2 API with one example each.")
    pause(1.2)
    perf = w.start(root, "Performance audit", "Profile the list view with 10k tasks and remove the worst bottleneck.")
    pause(1.2)
    deps = w.start(root, "Update dependencies", "Bump all minor versions, run the full test suite, report breaking changes.")
    w.linked(root, {login: "working", docs: "working", perf: "working", deps: "working"})
    pause(2.5)
    w.say(login, "Reproduced: the refresh token is cleared before the redirect fires.")
    w.subagent(perf, "Explore", "Find slow queries", "List every query run when the list view renders.",
               "Found 3 queries; the tag lookup runs once per task (N+1).")
    pause(2)
    w.queued(docs, "Keep it short: examples first, prose second.")
    pause(2)
    w.send(perf, login, "Heads-up: I'm profiling session.ts too. Ping me before you merge so we don't collide.")
    pause(2.5)
    flaky = w.start(perf, "Hunt flaky list test", "test_list_scroll fails 1 run in 5 on CI. Find out why.")
    w.linked(root, {login: "working", docs: "working", perf: "working", deps: "working", flaky: "working"})
    pause(2.5)
    w.send(login, perf, "Merging in ~10 min, touching only refreshToken(). You're clear.")
    pause(2)
    w.report(deps, "All minor bumps applied. 412 tests pass. One deprecation warning in the date picker, no breaking change.")
    w.linked(root, {login: "working", docs: "working", perf: "working", deps: "done", flaky: "working"})
    pause(2.5)
    task, brief = w.propose(root, "Add dark mode toggle", "Add a dark mode toggle to settings, persisted per user.")
    pause(3)
    w.report(flaky, "Root cause: the test scrolls before the virtual list measures rows. Fixed with a wait on first paint; 50/50 green runs.")
    pause(2)
    w.ask(login, "The redirect loop is fixed and covered by a regression test. Branch fix/login-loop is pushed; no PR yet.",
          "Open the pull request?", [("Open PR", "Yes, open the PR."), ("Not yet", "Hold the PR for now.")])
    w.report(login, "Fixed: the refresh token is now kept until the redirect completes. Regression test added. Waiting for your go to open the PR.")
    w.linked(root, {login: "needs input", docs: "working", perf: "working", deps: "done", flaky: "done"})
    pause(3)
    w.human(login, "Yes, open the PR.")
    pause(1.5)
    w.say(login, "PR opened: fix/login-loop, CI running.")
    pause(2)
    dark = w.accept(root, task, "Add dark mode toggle", brief)
    w.linked(root, {login: "working", docs: "working", perf: "working", deps: "done", flaky: "done", dark: "working"})
    pause(3)
    w.report(perf, "List view: 2.4 s → 0.3 s with 10k tasks by batching the tag lookup. Flaky test fixed by a sub-session.")
    pause(2.5)
    w.send(docs, root, "Question: should deprecated v1 endpoints appear in the reference, or only in the migration guide?")
    pause(2)
    w.send(root, docs, "Migration guide only. Keep the reference v2-only.")
    pause(3)
    w.report(docs, "API reference done: 23 endpoints, one runnable example each. Deprecated v1 endpoints moved to the migration guide.")
    w.report(dark, "Dark mode toggle added in settings, saved per user, follows the system theme by default.")
    w.linked(root, {login: "done", docs: "done", perf: "done", deps: "done", flaky: "done", dark: "done"})
    pause(2)
    w.ask(root, "All six tracks are done: login fix PR open, docs, 8x faster list, deps bumped, dark mode.",
          "Tag and publish v2.0?", [("Publish v2.0", "Go: tag and publish v2.0."), ("Wait for CI", "Wait for CI on the login PR first.")])
    return {"root": root, "login": login, "docs": docs, "perf": perf, "deps": deps, "flaky": flaky, "dark": dark, "task": task}
