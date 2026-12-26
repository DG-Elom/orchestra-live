# Contributing to orchestra-live

Thanks for your interest. The project is small on purpose: one Python file using only the standard library, two web pages without a build step, and tests that run in about a second.

## Get started

```bash
git clone https://github.com/DG-Elom/orchestra-live && cd orchestra-live
python3 orchestra.py --demo --open        # fictional sessions, nothing read from your disk
python3 -m unittest discover -s tests     # the whole test suite
```

Python 3.9+ and nothing else. You do not need Claude Code installed to work on most issues: `--demo` generates a fictional team in the real on-disk formats.

Looking for something to do? Issues labelled [`good first issue`](https://github.com/DG-Elom/orchestra-live/labels/good%20first%20issue) and [`help wanted`](https://github.com/DG-Elom/orchestra-live/labels/help%20wanted) are a good start. Comment on the issue before starting so two people don't work on the same thing. Questions and loose ideas go to [Discussions](https://github.com/DG-Elom/orchestra-live/discussions).

## Ground rules

- **Standard library only** on the server side, no build step on the web side. three.js is vendored in `web/vendor/`; no CDN, no network request.
- **No real data, ever.** Screenshots, fixtures and examples come from `--demo` or `demo.py`. A test fails if names, paths or ids from a real environment appear in the repository; never weaken it to make a change pass.
- **Read-only.** orchestra-live never writes to `~/.claude` or to the Claude Desktop folder, and never types into a session. Changes that would cross that line need a discussion first (see `docs/DECISIONS.md`).
- **Security checks stay.** `Host` header, per-run token, `Origin` check on `POST /open`.
- **Accessible.** Keyboard focus, screen-reader labels, `prefers-reduced-motion`, light and dark themes, phone width (375 px). New UI strings in English and French.

## Pull requests

- One topic per pull request, with a test when the change touches the parser or the server.
- Run `python3 -m unittest discover -s tests` before pushing.
- For UI changes, add a before/after screenshot taken with `--demo`.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `test:`…).

By contributing you agree that your contribution is released under the MIT License of the project, and to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
