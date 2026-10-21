# Security policy

orchestra-live reads private transcripts and serves them on `127.0.0.1`, so security reports are taken seriously.

## In scope

- another web page or local process reading the event stream or the state API (token, `Host` and `Origin` checks, DNS rebinding);
- `POST /open` running anything other than copying text and opening a `claude://` link for a well-formed `local_…` id;
- any write to `~/.claude`, the Claude Desktop folder, or outside the `--demo` temporary folder;
- any network request leaving the machine;
- real names, paths or ids leaking into the repository.

## Reporting

Please do **not** open a public issue. Use GitHub's private reporting: **Security** tab → **Report a vulnerability**, or [this link](https://github.com/DG-Elom/orchestra-live/security/advisories/new). Include the version (commit), your OS and Python version, and steps to reproduce.

You should get a first answer within a week. Only the latest commit on `main` is supported.
