# Notes for Claude Code

Start with `README.md`. The requirements are in `docs/requirements.md`, what is done in
`docs/requirements-traceability.md`, and how to test in `docs/testing.md`.

**On Windows, read `docs/windows-testing.md` first.** It covers setup, the manual checks that
need a person, and how to report back.

## The Pico

The test Pico may hold its owner's own programs. Before anything writes to it, list its files and
hash any that are not `/.pico-ide/` or `/lib/`. Afterwards, put them back exactly. If a run is
interrupted, check the hashes before saying the board is unchanged. Never print or quote a file
that holds passwords or Wi-Fi details.

## Git

- Work on a branch and open a pull request. Do not commit to `main`.
- Commit and push only when asked.
- Other Claude sessions may be using the same checkout. Check `git status` and the current branch
  before committing, and do not switch branches under them.
