#!/usr/bin/env python3
"""orchestra-live: a live dashboard for Claude Code sessions that orchestrate each other.

It reads the local JSONL transcripts that Claude Code writes under ~/.claude/projects/
(plus, when present, the session metadata Claude Desktop keeps next to them), turns
them into a small stream of events (launches, messages, reports, pending decisions)
and serves two views over Server-Sent Events: a graph and a 3D office.

Read-only: nothing is written to the transcripts and nothing leaves 127.0.0.1.
Python standard library only. Run: python3 orchestra.py   (or --demo)
"""
import argparse
import glob
import hmac
import json
import os
import re
import secrets
import shutil
import signal
import subprocess
import sys
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

__version__ = "0.1.0"
HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(HERE, "web")

# Text that reaches a session but was not typed by a person.
SKIP = ("<bash-input>", "<bash-stdout>", "<bash-stderr>", "<local-command", "<command-",
        "Another Claude session sent a message", "<cross-session-message",
        "This session is being continued", "<side-sessions-event", "<ci-monitor-event",
        "<task-notification>", "Stop hook feedback", "[Request interrupted", "Caveat:",
        "Background (from", "Base directory for this skill")
REPORT_RE = re.compile(r'session "([^"]*)" you started \((local_[0-9a-f-]+)\) finished a turn[^:]*: '
                       r'"(.*?)"(?: \(first|\s*Read it)', re.S)
STARTED_RE = re.compile(r'(?:Started session "([^"]*)" \()?session_id: (local_[0-9a-f-]+)(?:, name: ([\w-]+))?')
PROPOSED_RE = re.compile(r'Proposed "([^"]*)" \(task_id: (task_\w+)\)')
LINKED_RE = re.compile(r'([\w-]+) = (local_[0-9a-f-]+) \(([^)]*)\)')
AGENT_ID_RE = re.compile(r'agentId: (\w+)')
SR_RE = re.compile(r'<system-reminder>.*?</system-reminder>', re.S)
LOCAL_ID_RE = re.compile(r'local_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}')

START_TOOLS = ("mcp__ccd_session__start_session",)
MESSAGE_TOOLS = ("SendMessage", "mcp__ccd_session_mgmt__send_message")
ASK_TOOLS = ("mcp__ccd_turn__wrap_up",)
AGENT_TOOLS = ("Agent", "Task")

CHUNK = 8 << 20


def slug(title):
    """The short name the desktop app derives from a session title."""
    out = re.sub(r"-+", "-", re.sub(r"[^a-z0-9]", "-", title.lower())).strip("-")
    return out[:24].rstrip("-")


def text_of(content):
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return " ".join(x.get("text", "") for x in content if isinstance(x, dict) and x.get("type", "text") == "text")
    return ""


# --------------------------------------------------------------------------- locations
def default_projects_dir():
    if os.environ.get("ORCHESTRA_PROJECTS_DIR"):
        return os.environ["ORCHESTRA_PROJECTS_DIR"]
    base = os.environ.get("CLAUDE_CONFIG_DIR") or os.path.expanduser("~/.claude")
    return os.path.join(base, "projects")


def default_desktop_dir():
    if os.environ.get("ORCHESTRA_DESKTOP_DIR"):
        return os.environ["ORCHESTRA_DESKTOP_DIR"]
    if sys.platform == "darwin":
        base = os.path.expanduser("~/Library/Application Support/Claude")
    elif os.name == "nt":
        base = os.path.join(os.environ.get("APPDATA", ""), "Claude")
    else:
        base = os.path.expanduser("~/.config/Claude")
    return os.path.join(base, "claude-code-sessions")


class Desktop:
    """Claude Desktop keeps one JSON file per session: local id, transcript id, title, parent."""

    def __init__(self, root):
        self.root = root
        self.cache = {}   # path -> (mtime, parsed)

    def load(self):
        out = {}
        if not self.root or not os.path.isdir(self.root):
            return out
        paths = set()
        for pat in ("local_*.json", "*/local_*.json", "*/*/local_*.json"):
            paths.update(glob.glob(os.path.join(self.root, pat)))
        for p in paths:
            try:
                mt = os.path.getmtime(p)
            except OSError:
                continue
            hit = self.cache.get(p)
            if not hit or hit[0] != mt:
                try:
                    with open(p, encoding="utf-8") as fh:
                        d = json.load(fh)
                except (OSError, ValueError):
                    continue
                sf = d.get("spawnedFrom") if isinstance(d.get("spawnedFrom"), dict) else {}
                hit = (mt, {
                    "id": d.get("sessionId") or os.path.basename(p)[:-5],
                    "cli": d.get("cliSessionId") or "",
                    "title": d.get("title") or "",
                    "parent": sf.get("sessionId") or None,
                    "task": sf.get("taskId") or None,
                    "name": sf.get("name") or "",
                    "archived": bool(d.get("isArchived")),
                    "active": d.get("lastActivityAt") or d.get("createdAt") or 0,
                })
                self.cache[p] = hit
            out[hit[1]["id"]] = hit[1]
        return out


def pick_root(meta, query=None):
    """Local id of the session to follow: an explicit query, else the most recently
    active session tree that has at least one child."""
    if query:
        q = query.lower()
        exact = [m for m in meta.values() if q in (m["id"].lower(), m["cli"].lower())]
        if exact:
            return exact[0]["id"]
        fuzzy = [m for m in meta.values() if m["cli"].startswith(q) or q in m["title"].lower()]
        return max(fuzzy, key=lambda m: m["active"])["id"] if fuzzy else None
    kids = {}
    for m in meta.values():
        if m["parent"] in meta:
            kids.setdefault(m["parent"], []).append(m["id"])

    def activity(i, seen=()):
        return max([meta[i]["active"]] + [activity(k, seen + (i,)) for k in kids.get(i, []) if k not in seen])

    tops = [i for i in kids if not meta[i]["parent"] or meta[i]["parent"] not in meta]
    tops = tops or list(kids)
    return max(tops, key=activity) if tops else None


def newest_transcript(projects, project=None):
    mtimes = {}
    for f in glob.glob(os.path.join(projects, project if project else "*", "*.jsonl")):
        try:
            mtimes[f] = os.stat(f).st_mtime_ns
        except OSError:
            pass
    if not mtimes:
        return None
    top = max(mtimes.values())
    tied = [f for f, m in mtimes.items() if m == top]
    # Coarse file clocks (Linux) give a root and its child the same mtime: prefer a session that no
    # other session started, then the one that started first.
    return min(tied, key=_start_key) if len(tied) > 1 else tied[0]


def _start_key(path):
    started_by_other, first_ts = False, "~"
    try:
        with open(path, encoding="utf-8", errors="replace") as fh:
            for line in fh.read(200_000).splitlines():
                try:
                    d = json.loads(line)
                except ValueError:
                    continue
                if not isinstance(d, dict):
                    continue
                if first_ts == "~" and d.get("timestamp"):
                    first_ts = d["timestamp"]
                if d.get("type") == "user":
                    started_by_other = text_of((d.get("message") or {}).get("content")).startswith("Background (from")
                    break
    except OSError:
        pass
    return (started_by_other, first_ts, path)


# --------------------------------------------------------------------------- event hub
class Hub:
    """Ordered history of durable events plus a small table of volatile pulses."""

    def __init__(self):
        self.cond = threading.Condition()
        self.events = []
        self.pulses = {}       # node id -> {"at": epoch, "tool": name}
        self.pulse_ver = 0

    def emit(self, ev):
        with self.cond:
            ev["seq"] = len(self.events)
            self.events.append(ev)
            self.cond.notify_all()

    def pulse(self, node, **kw):
        with self.cond:
            self.pulses.setdefault(node, {}).update(kw)
            self.pulse_ver += 1
            self.cond.notify_all()


# --------------------------------------------------------------------------- tracker
class Tracker:
    def __init__(self, projects, desktop=None, root=None, project=None, since_hours=24):
        self.projects = projects
        self.desktop = Desktop(desktop) if desktop else None
        self.project = project
        self.query = root
        self.hub = Hub()
        self.lock = threading.RLock()
        self.nodes = {}
        self.files = {}          # transcript path -> node id
        self.offsets = {}
        self.pending = {}        # tool_use_id -> (node, tool name, input)
        self.briefs = {}         # brief prefix -> node id (fallback when no desktop metadata)
        self.alias = {}
        self.by_title = {}       # proposed title -> provisional id
        self.tasks = {}          # task id -> provisional id
        self.agents_seen = set()
        self.seen_user = set()
        self.brief_of = {}       # node id -> start of the brief it was launched with
        self.root_listed = set() # sessions seen at least once in the root's status list
        self.root_lists = 0      # how many status lists the root transcript carried
        self.meta = {}
        self.root = None
        self.mode = "none"
        self.since = time.time() - since_hours * 3600
        self.last_meta = 0

    # ---- nodes
    def res(self, i):
        while i in self.alias:
            i = self.alias[i]
        return i

    def node(self, nid, **kw):
        nid = self.res(nid)
        if nid != self.root and nid.startswith("local_"):
            self._merge_proposal(nid, kw)
        n = self.nodes.get(nid)
        if n is None:
            n = self.nodes[nid] = {"id": nid, "name": "", "title": "", "parent": None, "state": "", "kind": "session"}
            changed = True
        else:
            changed = False
        if nid == self.root:
            kw.pop("parent", None)
            kw["kind"] = "root"
        for k, v in kw.items():
            if v not in (None, "") and n.get(k) != v:
                n[k] = v
                changed = True
        auto = nid.replace("local_", "")[:8]
        if (not n["name"] or n["name"] == auto) and n["title"] and kw.get("name") in (None, ""):
            n["name"] = slug(n["title"]) or auto
            changed = True
        n["name"] = n["name"] or auto
        if changed:
            self.hub.emit({"kind": "node", "node": dict(n)})
        return n

    def _merge_proposal(self, nid, kw):
        """A proposed session was started: fold its provisional node into the real one."""
        tmp = None
        m = self.meta.get(nid)
        if m and m["task"] and m["task"] in self.tasks:
            tmp = self.tasks.pop(m["task"])
        else:
            name = kw.get("name") or (self.nodes.get(nid) or {}).get("name", "")
            for t in list(self.by_title):
                if t == kw.get("title") or (name and slug(t) == name):
                    tmp = self.by_title[t]
                    break
        if not tmp or tmp == nid or tmp not in self.nodes:
            return
        self.by_title = {t: v for t, v in self.by_title.items() if v != tmp}
        self.tasks = {t: v for t, v in self.tasks.items() if v != tmp}
        old = self.nodes.pop(tmp)
        kw.setdefault("title", old.get("title"))
        kw.setdefault("parent", old.get("parent"))
        if kw.get("state") == "proposed" or not kw.get("state"):
            kw["state"] = "idle"
        self.alias[tmp] = nid
        if tmp in self.brief_of:
            self.brief_of.setdefault(nid, self.brief_of[tmp])
        for b, v in list(self.briefs.items()):
            if v == tmp:
                self.briefs[b] = nid
        self.hub.emit({"kind": "alias", "from": tmp, "to": nid})

    def resolve(self, to):
        if not to or to.startswith(("local_", "agent-", "task_")):
            return to
        for n in self.nodes.values():
            if n["name"] == to or n["title"] == to:
                return n["id"]
        return to

    # ---- discovery
    def transcript_for(self, cli):
        pat = os.path.join(self.projects, self.project or "*", cli + ".jsonl")
        hits = glob.glob(pat)
        return hits[0] if hits else None

    def refresh(self):
        with self.lock:
            now = time.time()
            if self.desktop and now - self.last_meta > 2:
                self.last_meta = now
                self.meta = self.desktop.load()
            if self.root is None:
                self._choose_root()
            elif self.mode == "cli":
                self._adopt_desktop_root()
            if self.mode == "desktop":
                self._follow_desktop()
            self._scan_briefs()
            self._scan_subagents()

    def _choose_root(self):
        rid = pick_root(self.meta, self.query) if self.meta else None
        if rid:
            self.mode, self.root = "desktop", rid
            m = self.meta[rid]
            self.node(rid, title=m["title"] or "Root session", name="root")
            return
        # CLI fallback: a transcript id, a path, or the newest transcript.
        path = None
        if self.query and os.path.isfile(self.query):
            path = self.query
        elif self.query:
            path = self.transcript_for(self.query) or next(iter(glob.glob(
                os.path.join(self.projects, self.project or "*", self.query + "*.jsonl"))), None)
        elif self.project or not self.meta:
            path = newest_transcript(self.projects, self.project)
        if path:
            self.mode = "cli"
            self.root = os.path.basename(path)[:-6]
            self.files[path] = self.root
            self.node(self.root, title="Root session", name="root")

    def _adopt_desktop_root(self):
        """The desktop file of a session can appear after its transcript. Until then the root only has its
        transcript id, and messages sent to its desktop id would point at an unknown session."""
        rid = next((m["id"] for m in self.meta.values() if m["cli"] == self.root), None)
        if not rid or rid == self.root:
            return
        old, self.mode, self.root = self.root, "desktop", rid
        self.alias[old] = rid
        self.files = {p: rid if i == old else i for p, i in self.files.items()}
        was = self.nodes.pop(old, {})
        self.nodes.pop(rid, None)
        for n in self.nodes.values():
            if n["parent"] == old:
                n["parent"] = rid
        self.node(rid, title=self.meta[rid]["title"] or was.get("title") or "Root session", name="root")
        self.hub.emit({"kind": "alias", "from": old, "to": rid})

    def _follow_desktop(self):
        tracked = {self.res(i) for i in self.nodes}
        grew = True
        while grew:
            grew = False
            for m in self.meta.values():
                if m["id"] not in tracked and m["parent"] and self.res(m["parent"]) in tracked:
                    tracked.add(m["id"])
                    grew = True
        for i in tracked:
            m = self.meta.get(i)
            if not m:
                continue
            if i != self.root:
                cur = (self.nodes.get(i) or {}).get("state")
                state = "archived" if m["archived"] else "idle" if cur == "archived" else None
                self.node(i, title=m["title"], name=m["name"] or None,
                          parent=self.res(m["parent"]) if m["parent"] else None, state=state)
            if m["cli"] and m["cli"] not in self.files.values():
                p = self.transcript_for(m["cli"])
                if p:
                    self.files[p] = i
                    self.briefs = {b: v for b, v in self.briefs.items() if v != i}

    def _scan_briefs(self):
        """Without desktop metadata, find a child's transcript by its first prompt."""
        if not self.briefs:
            return
        known = set(self.files)
        for f in glob.glob(os.path.join(self.projects, self.project or "*", "*.jsonl")):
            if f in known:
                continue
            try:
                if os.path.getmtime(f) < self.since:
                    continue
                with open(f, encoding="utf-8", errors="replace") as fh:
                    head = fh.read(200_000)
            except OSError:
                continue
            for prefix, nid in list(self.briefs.items()):
                if json.dumps(prefix, ensure_ascii=False)[1:-1] in head:
                    self.files[f] = self.res(nid)
                    del self.briefs[prefix]
                    break

    def _scan_subagents(self):
        for path, nid in list(self.files.items()):
            if nid.startswith("agent-"):
                continue
            sub = os.path.join(path[:-6], "subagents")
            for mp in glob.glob(os.path.join(sub, "agent-*.meta.json")):
                aid = os.path.basename(mp)[:-10]
                if aid in self.agents_seen:
                    continue
                try:
                    with open(mp, encoding="utf-8") as fh:
                        m = json.load(fh)
                except (OSError, ValueError):
                    continue
                self.agents_seen.add(aid)
                self.node(aid, kind="subagent", parent=self.res(nid), name=(m.get("agentType") or "agent").lower(),
                          title=m.get("description") or "", state="working")
                jp = os.path.join(sub, aid + ".jsonl")
                if os.path.exists(jp):
                    self.files[jp] = aid

    # ---- reading
    def tail(self):
        for path, nid in list(self.files.items()):
            try:
                size = os.path.getsize(path)
            except OSError:
                continue
            off = self.offsets.get(path, 0)
            if size < off:          # truncated or rewritten: start over
                off = 0
            if size == off:
                continue
            with open(path, "rb") as fh:
                fh.seek(off)
                while off < size:
                    chunk = fh.read(min(CHUNK, size - off))
                    end = chunk.rfind(b"\n") + 1
                    if not end:
                        if len(chunk) < CHUNK:
                            break   # partial last line: wait for the rest
                        end = len(chunk)
                    for line in chunk[:end].splitlines():
                        if line:
                            try:
                                d = json.loads(line)
                            except ValueError:
                                continue
                            with self.lock:
                                try:
                                    self.parse(self.res(nid), d)
                                except (KeyError, TypeError, AttributeError):
                                    pass
                    off += end
                    fh.seek(off)
            self.offsets[path] = off
            self.hub.pulse(self.res(nid), at=os.path.getmtime(path))

    def parse(self, nid, d):
        ts = d.get("timestamp", "")
        msg = d.get("message") or {}
        content = msg.get("content")
        typ = d.get("type")
        if typ == "assistant" and isinstance(content, list):
            for c in content:
                if not isinstance(c, dict):
                    continue
                if c.get("type") == "text" and (c.get("text") or "").strip():
                    self.hub.emit({"kind": "activity", "node": nid, "ts": ts, "text": c["text"].strip()[:400]})
                elif c.get("type") == "tool_use":
                    self._tool_use(nid, ts, c)
        elif typ == "attachment":
            att = d.get("attachment") or {}
            if att.get("type") == "queued_command":   # typed while the session was busy
                text = text_of(att.get("prompt"))
                self._linked(nid, text)
                self._human(nid, ts, text, d)
        elif typ == "user":
            text = ""
            if isinstance(content, list):
                for c in content:
                    if isinstance(c, dict) and c.get("type") == "tool_result" and c.get("tool_use_id") in self.pending:
                        self._tool_result(nid, ts, c, d.get("toolUseResult"))
                text = text_of(content)
            elif isinstance(content, str):
                text = content
            self._linked(nid, text)
            for m in REPORT_RE.finditer(text):
                self.node(m.group(2), title=m.group(1), parent=None if m.group(2) in self.nodes else nid)
                self.hub.emit({"kind": "report", "from": self.res(m.group(2)), "to": nid, "ts": ts, "text": m.group(3)})
            if not d.get("isMeta") and not d.get("toolUseResult") and not d.get("isSidechain"):
                self._human(nid, ts, text, d)

    def _human(self, nid, ts, text, d):
        human = SR_RE.sub("", text or "").strip()
        if not human or human.startswith(SKIP):
            return
        brief = self.brief_of.get(nid)
        if brief and brief in human:    # the launch brief, already shown as a launch
            return
        key = (nid, human[:300])        # a queued prompt shows up again once processed
        if key in self.seen_user:
            return
        self.seen_user.add(key)
        self.hub.emit({"kind": "user", "from": "user", "to": nid, "ts": ts, "text": human[:2000]})

    def _linked(self, nid, text):
        if "Linked sessions now" not in (text or ""):
            return
        listed = set()
        for m in LINKED_RE.finditer(text):
            sid = m.group(2)
            listed.add(sid)
            parts = [x.strip() for x in m.group(3).split(",")]
            by = next((x[11:] for x in parts if x.startswith("started by ")), None)
            # Entries without "started by" are children of the session that started them all,
            # which is only known for sure when this reminder sits in the root's transcript.
            pid = self.resolve(by) if by else (nid if nid == self.root else None)
            known = self.meta.get(sid)
            parent = None if known else pid if pid and (pid.startswith("local_") or pid == self.root) else None
            if known and known["archived"]:
                state = "archived"
            elif nid == self.root or sid not in self.nodes or not self.root_lists:
                state = parts[0]
            else:
                # Child transcripts are read after the root and carry older lists:
                # only the root's list is trusted for the state of a known session.
                state = None
            self.node(sid, name=m.group(1), state=state, parent=parent)
        if nid == self.root:
            self.root_lists += 1
            self.root_listed |= listed
            # Without desktop metadata, a session that left the root's list was archived.
            # One never listed yet may just be newer than this list: leave it alone.
            for n in list(self.nodes.values()):
                if (n["id"] in self.root_listed and n["id"] not in listed
                        and n["id"] not in self.meta and n["state"] != "archived"):
                    self.node(n["id"], state="archived")

    def _tool_use(self, nid, ts, c):
        name, inp = c.get("name") or "", c.get("input") or {}
        if name in MESSAGE_TOOLS and (inp.get("message") or inp.get("text")):
            to = inp.get("to") or inp.get("session_id") or inp.get("sessionId") or ""
            self.hub.emit({"kind": "message", "from": nid, "to": self.resolve(str(to)), "ts": ts,
                           "text": str(inp.get("message") or inp.get("text"))})
        elif name in ASK_TOOLS:
            acts = [{"label": x.get("label") or x.get("action", ""),
                     "text": x.get("message") or x.get("label") or x.get("action", "")}
                    for x in inp.get("actions") or [] if isinstance(x, dict)]
            self.hub.emit({"kind": "ask", "node": nid, "ts": ts, "ask": inp.get("ask", ""),
                           "recap": inp.get("recap", ""), "actions": acts})
        elif name in START_TOOLS or name in AGENT_TOOLS:
            if c.get("id"):
                self.pending[c["id"]] = (nid, name, inp)
        elif not name.startswith(("mcp__ccd_", "advisor")):
            self.hub.pulse(nid, tool=name)

    def _tool_result(self, nid, ts, c, tur):
        parent, tool, inp = self.pending.pop(c["tool_use_id"])
        res = text_of(c.get("content"))
        if tool in AGENT_TOOLS:
            aid = (tur or {}).get("agentId") if isinstance(tur, dict) else None
            if not aid:
                m = AGENT_ID_RE.search(res)
                aid = m.group(1) if m else None
            if not aid:
                return
            aid = "agent-" + aid
            done = isinstance(tur, dict) and tur.get("status") == "completed"
            self.node(aid, kind="subagent", parent=parent, title=inp.get("description", ""),
                      name=(inp.get("subagent_type") or "agent").lower(), state="done" if done else "working")
            self.hub.emit({"kind": "launch", "from": parent, "to": aid, "ts": ts,
                           "text": (inp.get("description") or "") + "\n\n" + (inp.get("prompt") or "")})
            if done:
                body = AGENT_ID_RE.split(res)[0].strip()
                self.hub.emit({"kind": "report", "from": aid, "to": parent, "ts": ts, "text": body[:400]})
            return
        m = STARTED_RE.search(res)
        p = PROPOSED_RE.search(res)
        title = inp.get("title") or (m.group(1) if m else "") or ""
        if m:
            child = m.group(2)
            self.node(child, title=title, parent=parent, state="working", name=m.group(3) or None)
        elif p:
            title = title or p.group(1)
            known = [n["id"] for n in self.nodes.values() if n["id"].startswith("local_")
                     and (n["title"] == title or n["name"] == slug(title))]
            if known:
                child = known[0]
                self.node(child, title=title, parent=parent)
            else:
                child = p.group(2)
                self.tasks[child] = child
                self.by_title[title] = child
                self.node(child, title=title, parent=parent, state="proposed", kind="proposal")
        else:
            return
        brief = (inp.get("prompt") or "").strip()
        if brief:
            self.brief_of[child] = brief[:120]
        if brief and child not in self.files.values():
            self.briefs[brief[:120]] = child
        self.hub.emit({"kind": "launch", "from": parent, "to": self.res(child), "ts": ts,
                       "text": title + ("\n\n" + brief if brief else ""), "proposal": bool(p and not m)})

    def loop(self, interval=0.7):
        while True:
            try:
                self.refresh()
                self.tail()
            except Exception as e:  # keep the dashboard alive; report and retry
                print(f"orchestra: {type(e).__name__}: {e}", file=sys.stderr, flush=True)
            time.sleep(interval)

    def snapshot(self):
        with self.lock:
            return {"root": self.root, "mode": self.mode, "nodes": [dict(n) for n in self.nodes.values()],
                    "alias": dict(self.alias), "events": len(self.hub.events)}


# --------------------------------------------------------------------------- http
def open_session(sid, text):
    """Copy the prepared reply and open the session in Claude Desktop (claude:// deep link)."""
    url = "claude://claude.ai/epitaxy/" + sid
    copied = False
    if text:
        for cmd in (["pbcopy"], ["wl-copy"], ["xclip", "-selection", "clipboard"], ["clip"]):
            if shutil.which(cmd[0]):
                copied = subprocess.run(cmd, input=text.encode(), check=False).returncode == 0
                break
    opener = "open" if sys.platform == "darwin" else "xdg-open" if shutil.which("xdg-open") else None
    if os.name == "nt":
        opened = subprocess.run(["cmd", "/c", "start", "", url], check=False).returncode == 0
    elif opener:
        opened = subprocess.run([opener, url], check=False).returncode == 0
    else:
        opened = False
    return {"opened": opened, "copied": copied}


OFFICE_MODULES = ("kit", "landscape", "floorplan", "room", "people", "stage", "team", "office")


def make_handler(tr, token, port_ref, opener=open_session):
    pages = {"/": "index.html", "/index.html": "index.html", "/office": "office.html", "/office.html": "office.html"}
    static = {"/vendor/three.min.js": ("vendor/three.min.js", "text/javascript; charset=utf-8"),
              "/common.js": ("common.js", "text/javascript; charset=utf-8"),
              "/favicon.svg": ("favicon.svg", "image/svg+xml")}
    # The office view, in load order. An explicit list: the URL never becomes a file path.
    for name in OFFICE_MODULES:
        static[f"/office/{name}.js"] = (f"office/{name}.js", "text/javascript; charset=utf-8")

    class H(BaseHTTPRequestHandler):
        server_version = "orchestra-live/" + __version__

        def log_message(self, *a):
            pass

        def _host_ok(self):
            # Blocks DNS rebinding: only our own loopback names are accepted.
            host = (self.headers.get("Host") or "").lower()
            p = port_ref[0]
            return host in (f"127.0.0.1:{p}", f"localhost:{p}", f"[::1]:{p}")

        def _deny(self, code, why):
            self.send_response(code)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.end_headers()
            self.wfile.write(why.encode())

        def _json(self, code, obj):
            body = json.dumps(obj).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def _token_ok(self, given):
            return bool(given) and hmac.compare_digest(given, token)

        def do_POST(self):
            try:
                n = min(int(self.headers.get("Content-Length") or 0), 64_000)
            except ValueError:
                n = 0
            raw = self.rfile.read(n) if n else b""
            if not self._host_ok():
                return self._deny(403, "bad host")
            origin = self.headers.get("Origin")
            p = port_ref[0]
            if origin and origin not in (f"http://127.0.0.1:{p}", f"http://localhost:{p}", f"http://[::1]:{p}"):
                return self._deny(403, "bad origin")
            if not self._token_ok(self.headers.get("X-Orchestra-Token", "")):
                return self._deny(403, "bad token")
            if urlsplit(self.path).path != "/open":
                return self._deny(404, "not found")
            try:
                body = json.loads(raw or b"{}")
            except ValueError:
                body = {}
            body = body if isinstance(body, dict) else {}
            sid, text = str(body.get("id", "")), str(body.get("text", ""))[:20_000]
            if not LOCAL_ID_RE.fullmatch(sid):
                return self._json(400, {"error": "invalid session id"})
            r = opener(sid, text)
            self._json(200 if r["opened"] else 500, r)

        def do_GET(self):
            if not self._host_ok():
                return self._deny(403, "bad host")
            u = urlsplit(self.path)
            q = parse_qs(u.query)
            if u.path == "/events":
                if not self._token_ok((q.get("token") or [""])[0]):
                    return self._deny(403, "bad token")
                return self._sse(int((q.get("from") or ["0"])[0] or 0))
            if u.path == "/api/state":
                if not self._token_ok(self.headers.get("X-Orchestra-Token", "") or (q.get("token") or [""])[0]):
                    return self._deny(403, "bad token")
                return self._json(200, tr.snapshot())
            if u.path in static:
                rel, ctype = static[u.path]
                return self._file(rel, ctype)
            if u.path in pages:
                return self._file(pages[u.path], "text/html; charset=utf-8", inject=True)
            self._deny(404, "not found")

        def _file(self, rel, ctype, inject=False):
            try:
                with open(os.path.join(WEB, rel), "rb") as fh:
                    body = fh.read()
            except OSError:
                return self._deny(404, "not found")
            if inject:
                body = body.replace(b"__ORCHESTRA_TOKEN__", token.encode())
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Security-Policy",
                             "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
                             "img-src 'self' data:; connect-src 'self'")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            self.wfile.write(body)

        def _sse(self, start):
            hub = tr.hub
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Cache-Control", "no-cache")
            self.end_headers()
            i, pv = 0, -1
            try:
                snap = tr.snapshot()
                self.wfile.write(f"data: {json.dumps({'kind': 'hello', 'root': snap['root'], 'mode': snap['mode'], 'version': __version__})}\n\n".encode())
                for n in snap["nodes"]:
                    self.wfile.write(f"data: {json.dumps({'kind': 'node', 'node': n}, ensure_ascii=False)}\n\n".encode())
                for a, b in snap["alias"].items():
                    self.wfile.write(f"data: {json.dumps({'kind': 'alias', 'from': a, 'to': b})}\n\n".encode())
                i = max(0, start)
                while True:
                    with hub.cond:
                        if i >= len(hub.events) and pv == hub.pulse_ver:
                            hub.cond.wait(15)
                        batch = hub.events[i:i + 2000]
                        pulses = dict(hub.pulses) if pv != hub.pulse_ver else None
                        pv = hub.pulse_ver
                    out = [f"data: {json.dumps(ev, ensure_ascii=False)}\n\n" for ev in batch]
                    if pulses is not None:
                        out.append(f"data: {json.dumps({'kind': 'pulse', 'nodes': pulses})}\n\n")
                    if not out:
                        out.append(": ping\n\n")
                    self.wfile.write("".join(out).encode())
                    self.wfile.flush()
                    i += len(batch)
            except (BrokenPipeError, ConnectionResetError, OSError):
                return
    return H


def bind(port):
    """The first free port from `port` upwards (0 = any)."""
    candidates = [0] if port == 0 else range(port, port + 30)
    for p in candidates:
        try:
            s = ThreadingHTTPServer(("127.0.0.1", p), BaseHTTPRequestHandler)
            return s
        except OSError:
            continue
    raise SystemExit(f"orchestra: no free port from {port}")


def serve(tr, port=8765, open_browser=False, opener=open_session, quiet=False):
    token = secrets.token_urlsafe(18)
    srv = bind(port)
    ref = [srv.server_address[1]]
    srv.RequestHandlerClass = make_handler(tr, token, ref, opener)
    srv.daemon_threads = True
    url = f"http://127.0.0.1:{ref[0]}/"
    if not quiet:
        print(f"orchestra-live {__version__}  {url}  (3D office: {url}office)", flush=True)
    if open_browser:
        threading.Timer(0.8, webbrowser.open, (url,)).start()
    return srv, token


def main(argv=None):
    ap = argparse.ArgumentParser(prog="orchestra", description="Live dashboard for orchestrated Claude Code sessions.")
    ap.add_argument("--root", help="session to follow: desktop local_… id, transcript id, title words, or a .jsonl path "
                                   "(default: the most recently active session tree)")
    ap.add_argument("--project", help="limit to one folder under ~/.claude/projects")
    ap.add_argument("--projects-dir", default=default_projects_dir(), help="default: %(default)s")
    ap.add_argument("--desktop-dir", default=default_desktop_dir(), help="Claude Desktop session metadata (optional)")
    ap.add_argument("--port", type=int, default=8765, help="first port to try (default: %(default)s)")
    ap.add_argument("--open", action="store_true", help="open the dashboard in the browser")
    ap.add_argument("--demo", action="store_true", help="run on a generated, fictional set of sessions")
    ap.add_argument("--demo-speed", type=float, default=1.0, help=argparse.SUPPRESS)
    ap.add_argument("--version", action="version", version=__version__)
    a = ap.parse_args(argv)

    if a.demo:
        sys.path.insert(0, HERE)   # python3 -I does not add the script folder
        import demo
        world = demo.World.temporary()
        threading.Thread(target=demo.scenario, args=(world,), kwargs={"speed": a.demo_speed}, daemon=True).start()
        a.projects_dir, a.desktop_dir, a.root, a.project = world.projects, world.desktop, None, None
        print(f"demo data in {world.base} (fictional, removed on exit)", flush=True)

    tr = Tracker(a.projects_dir, a.desktop_dir, a.root, a.project)
    tr.refresh()
    if tr.root is None and not a.demo:
        print("orchestra: no Claude Code transcript found yet; waiting (see --root / --projects-dir)", file=sys.stderr)
    threading.Thread(target=tr.loop, daemon=True).start()
    srv, _ = serve(tr, a.port, a.open)
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))   # so the demo folder is removed on stop too
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        if a.demo:
            shutil.rmtree(world.base, ignore_errors=True)


if __name__ == "__main__":
    main()
