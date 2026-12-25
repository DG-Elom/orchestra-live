# orchestra-live

**A live dashboard for Claude Code sessions that orchestrate each other.**

When one Claude Code session starts others (side sessions in Claude Desktop, or sub-agents in the CLI), the work quickly turns into a small team: who launched whom, who is waiting for you, who just reported back. orchestra-live reads the transcripts Claude Code already writes on your machine and shows that team as it works, in a graph and in a 3D office where each agent gets up and walks over to hand in its report.

![3D office replay: agents walk to their manager to hand in reports](docs/media/office-replay.webp)

*Fictional demo data (`--demo`). Nothing here comes from a real project.*

| Graph view | 3D office |
|---|---|
| ![Graph view with pending decision](docs/media/graph-light.png) | ![3D office overview](docs/media/office-light.webp) |

In dark mode the office works through the evening: [see it](docs/media/office-dark.webp). On a phone: [graph](docs/media/graph-mobile.png) (sessions as an indented list) · [3D office](docs/media/office-mobile.webp) (the camera turns to fill the portrait screen).

## Quickstart

```bash
git clone https://github.com/DG-Elom/orchestra-live && cd orchestra-live
python3 orchestra.py --demo --open   # fictional sessions, nothing read from your disk
python3 orchestra.py --open          # your own sessions
```

Python 3.9+ and nothing else: no `pip install`, no build step, no network access. The server picks the first free port from 8765 and prints the URL.

| Option | What it does |
|---|---|
| *(none)* | Follows the most recently active session tree (a session that started at least one other). |
| `--root X` | Follows a given session: Claude Desktop `local_…` id, transcript id, a few words of its title, or a `.jsonl` path. |
| `--project NAME` | Only looks in one folder of `~/.claude/projects`. |
| `--port N` | First port to try (default 8765). |
| `--projects-dir`, `--desktop-dir` | Non-standard locations (also `ORCHESTRA_PROJECTS_DIR`, `ORCHESTRA_DESKTOP_DIR`, `CLAUDE_CONFIG_DIR`). |
| `--demo` | Generates a fictional team in a temporary folder and replays two minutes of its work. |

## What you see

- **Launches** (violet): a session starts another one, or proposes it (dashed card until you accept it).
- **Messages** (orange): sessions talking to each other with `SendMessage`.
- **Reports** (green): a session finishes a turn and its summary reaches the session that started it.
- **You** (grey): what you typed into a session, including messages queued while it was busy.
- **Decisions waiting**: when a session ends its turn with a question, a card appears with its suggested answers. A click copies the answer and opens that session in Claude Desktop; **you paste and send it yourself**. The dashboard never types into a session.

The 3D office adds a **chronological replay** (the whole history, at 1× to 8×, with a scrubber), a **presentation mode** (full screen, the camera follows whoever is walking, large captions) and a details panel per agent. People walk between the desks, hand their report over in person and go back to work; new sessions come in through the door, archived ones leave. Everything in the scene (furniture, people, trees, lake) is drawn by code: there is no image or model to download. Keyboard: arrows rotate, `+`/`-` zoom, `f` overview, `r` replay, `p` presentation, `Esc` exit.

Both views follow the system light/dark theme (or a toggle), work on a phone, respect `prefers-reduced-motion`, and have keyboard focus and screen-reader labels. The interface switches to French when the browser asks for it (`?lang=en` / `?lang=fr` to force).

## How it works

```
~/.claude/projects/<project>/<session>.jsonl          ← transcripts (Claude Code writes them)
~/.claude/projects/<project>/<session>/subagents/     ← CLI sub-agents
~/Library/Application Support/Claude/claude-code-sessions/…/local_*.json   ← Claude Desktop metadata (optional)
        │
        ▼  orchestra.py — tails the files every 0.7 s, keeps only what matters
        │  (start_session results, proposals, SendMessage, wrap-up questions,
        │   "finished a turn" reports, "Linked sessions now" states, queued prompts)
        ▼
   Server-Sent Events on 127.0.0.1  ──►  web/index.html (graph)  ·  web/office.html + web/office/*.js (three.js)
```

- **Finding the tree.** Claude Desktop keeps one small JSON file per session with its transcript id, title, parent (`spawnedFrom`) and archive flag. When those files exist, the tree is exact and the transcript of each child is found directly. Without them (CLI only, Linux, Windows), orchestra-live follows the newest transcript, recognises children from the `start_session` results and the first prompt of each new transcript, and shows CLI sub-agents from their `subagents/` folder.
- **Proposals.** A session proposed but not started appears as a dashed card. Once you start it, the provisional card merges into the real session (by task id, or by title as a fallback).
- **Performance.** Transcripts are read incrementally from the last offset, in 8 MB chunks; a partial last line waits for its newline. On the author's machine a 107 MB transcript is parsed from scratch in about 0.3 s (see [docs/DECISIONS.md](docs/DECISIONS.md)).

## Privacy and security model

- **Read-only.** orchestra-live never writes to `~/.claude` or to the Claude Desktop folder. The `--demo` mode writes only to a temporary folder and deletes it on exit (a folder left by a killed run is removed at the next `--demo` start).
- **Local only.** The server listens on `127.0.0.1`. Nothing is sent anywhere: no analytics, no CDN (three.js is vendored in `web/vendor/`), no network request besides your browser talking to the local server.
- **Other web pages cannot read or drive it.** Requests must carry the loopback `Host` header (blocks DNS rebinding); the event stream, the state API and the "open session" action need a random token generated at each start and embedded in the page; `POST /open` also checks the `Origin` and accepts only a well-formed `local_…` id. Pages are served with a Content-Security-Policy that restricts every resource to the same origin.
- **What "open session" does.** It copies the text you chose to the clipboard (`pbcopy`, `wl-copy`, `xclip` or `clip`) and opens `claude://claude.ai/epitaxy/<id>`, the deep link Claude Desktop uses for a session. That link is not a documented API and may change.

## Limits

- It shows what the transcripts say. Session states ("working", "idle", "done") come from the status notes Claude Desktop injects and from file activity, so they can lag by a few seconds.
- The transcript format is internal to Claude Code and can change between versions. The parser is tolerant (unknown lines are skipped) and covered by tests, but a format change may hide some events until it is updated.
- Claude Desktop metadata is read from its macOS location by default; on other systems pass `--desktop-dir` or rely on the transcript-only mode.
- "Open session" needs Claude Desktop. In the CLI, the dashboard is view-only.
- Tested on macOS (Python 3.9, 3.11, 3.15) and Linux (Ubuntu 25.04, Python 3.13). Not tested on Windows yet.
- Not affiliated with or endorsed by Anthropic.

## Development

```bash
python3 -m unittest discover -s tests   # parser, root detection, HTTP security, no-real-data check
python3 orchestra.py --demo --port 8770
```

The tests and the demo use the same generator (`demo.py`), which writes fictional transcripts in the real on-disk formats, so screenshots and tests both go through the real parser. A test fails if names, paths or ids from the author's own environment ever appear in the repository.

## License

MIT. three.js (r128) is MIT, © three.js authors, see `web/vendor/THREE-LICENSE.txt`.
