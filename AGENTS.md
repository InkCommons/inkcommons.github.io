# Working on the InkCommons website

See [README.md](README.md) for the tooling (`just`, Bun, Playwright) and the page conventions.

## Running the checks

- Run `just check`, `just check-model` or `just test [suites…]` with `CHECK_PORT` unset. Each run starts its own server on a free port and checks, with a per-run token, that the suites talk to that server and not to one that another worktree or agent left running.
- **Never pass a fixed port when running checks in parallel.** A `CHECK_PORT` that is already in use makes the run fail immediately.
- Do not start a long-lived `just serve` on a shared port for the checks; the recipes manage their own server.
