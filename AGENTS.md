# AGENTS.md

The guidance for this repository is in [CLAUDE.md](CLAUDE.md). It applies to
every coding agent, whatever the name of the file says. Read it in full before
changing anything: most of it records a defect that has already happened here.

This file used to be a copy. The two drifted apart, and this one went on
describing rules that had long been replaced.

Four things cost money, data or a secret when they go wrong:

- `pnpm capture:serp` spends the user's search allowance, and `pnpm alert:test`
  sends a real push. Run neither unless the user asks for it.
- `data/app.db` is the user's own database. Try things out against another
  file by setting `DATABASE_URL`.
- Keys and the ntfy topic live in `.env` and nowhere else. None of them is
  printed, logged, committed or shown on a screen, not even in part.
- `pnpm verify` decides whether the tree is sound. Run it before calling
  anything done.
