# Design decisions

## Python standard library, not a Rust binary (October 2026)

**Decision:** keep a single Python file using only the standard library.

**Why.** The server's job is to tail a few files and push small JSON events; all rendering happens in the browser. The only heavy moment is the first read of a large transcript, and it is fast enough:

| Measure (MacBook, Python 3.15) | Result |
|---|---|
| 107 MB transcript, 3,932 lines, `json.loads` on every line | 0.16 s |
| Same file through the full tracker (parse + events) | 0.32 s, 465 events |
| Same file with a byte-level pre-filter before `json.loads` | 0.24 s (slower: a few huge lines dominate, and substring scans over them cost more than parsing) |

A Rust binary would bring this down to perhaps 0.1 s, which nobody would notice, and would cost:

- a toolchain to build it, and CI to cross-compile for macOS (two architectures), Linux and Windows;
- signing and notarisation on macOS, otherwise Gatekeeper blocks a downloaded binary;
- a second language for contributors who mostly know Python or JavaScript.

`python3 orchestra.py` is already one command, with nothing to install on macOS and most Linux systems.

**Revisit if** the first parse of a real transcript takes more than 2 s, or memory goes above ~200 MB with long-running sessions. Then a Rust (or Go) port of `orchestra.py` behind the same HTTP/SSE contract would keep the web views unchanged.

**Dropped along the way:** the byte pre-filter mentioned above, because the measurement showed it made things slower.

## Desktop metadata first, transcript heuristics as fallback

Claude Desktop stores, for every session, its transcript id and its parent. Reading those files gives an exact tree and avoids guessing which new transcript belongs to which child. The older heuristic (match a child's first prompt against the brief its parent sent) stays as a fallback for the CLI and for systems where those files are elsewhere.

## Security on localhost

A local dashboard is still reachable by any web page the user visits (cross-site requests, DNS rebinding). Transcripts are private, and `/open` touches the clipboard, so every request checks the `Host` header, and the event stream, the state API and `/open` require a per-run token embedded in the served page. `/open` also checks `Origin` and validates the session id format before running anything.

## Vendored three.js

Loading three.js from a CDN would contradict the "nothing leaves your machine" promise and break offline use. r128 (the last release shipping `three.min.js` as a global build) is vendored with its license; its SHA-256 is recorded in `web/vendor/THREE-LICENSE.txt`.

## Replies are copied, never sent

Decision cards copy a reply and open the session; the person pastes and sends it. A dashboard that could type into running agents would be a much larger trust boundary, and the point of a decision card is that a human makes the call.
