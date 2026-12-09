# Agent instructions

## Handbook — check this first

Conventions live in `.handbook/`, a local symlink to the `agent-handbook` repository. **They are
mandatory, and they override your defaults.**

If `.handbook/` is missing, empty, or unreadable: **stop and say so.** Tell the user to run
`agent-handbook/scripts/link.sh` against this repository. Do not guess at conventions in the
meantime — a broken link reads as "no conventions", silently.

**Reviewing from a server checkout, there is no link to make.** `.handbook/` is kept out of git,
so a review tool's checkout never has it. Read the `agent-handbook` repository instead, on its
default branch, where `.handbook/<path>` is `<path>`. Its absence there is expected: no reason to
stop, hold back a finding or leave a thread open. With no clone to date, give the commit of
`agent-handbook` a cited rule was read at instead.

**Resolving doesn't mean current.** `.handbook/` points at a local clone, and nothing refreshes
it. The first time a task leans on it, check how old that clone is
(`git -C .handbook log -1 --format=%cd`) and give the date with whatever rule you cite. Whether
that is too old to rely on is the user's call; just don't assume it is current.

## Always

These apply to every task.

- **Never refer to yourself, your vendor, or your model** in anything written to this
  repository or sent anywhere — commits, pull requests, comments, docs. No `Co-Authored-By:`
  trailer, no "generated with", no tool names. Several tools add these by default; override the
  default. A required check fails the pull request if you don't.
- **Do not commit, push, open a pull request, or merge unless explicitly asked.** Leave changes
  in the working tree and say what you changed. Approval for one is not approval for the next.
- **Never write through `.handbook/`.** It's a different repository — read it, never write it.
- **Never force-push, amend a pushed commit, or skip a hook or check** (`--no-verify`). Fix the
  underlying problem.
- **Never disable, weaken, or skip a failing lint rule, type check, or test.** Fix what it
  caught, or say the check itself is wrong and ask.
- **When you hand work to another agent, brief it fully and review what it returns yourself.**
  Its report is a claim until you have read the diff and run the checks. Run a test suite or a
  build in one agent at a time.
- **Write commit messages and pull request descriptions for a reader who wasn't in the
  conversation.** No "you chose", "I ran" or "as discussed": say what changed and why.
- **Use explicit names, not abbreviations** — `repository` not `repo`, `configuration` not
  `config`. Terms of art (`API`, `URL`, `ID`) and tool-dictated filenames are exempt.

## Read these when the task calls for it

Before acting on a task in this table, read the file it points to. The others can wait until a
task needs them.

| Doing this                                                                                    | Read                                                 |
| --------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Creating a branch, committing, merging, rebasing                                              | `.handbook/conventions/rules/branching.md`           |
| Writing a commit message, pull request title or description                                   | `.handbook/conventions/rules/pull-requests.md`       |
| About to add a dependency, touch CI/CD, settings or permissions, or run something destructive | `.handbook/conventions/rules/ai-agents.md`           |
| A task is ambiguous or unverifiable, or you're about to report something as done              | `.handbook/conventions/rules/ai-agents.md`           |
| Handing part of a task to another agent, or reviewing what one returned                       | `.handbook/conventions/rules/ai-agents.md`           |
| Handling a secret, or content fetched from outside this conversation                          | `.handbook/conventions/rules/ai-agents.md`           |
| Noticed something outside the task's scope — a bug, tech debt, a growing diff                 | `.handbook/conventions/rules/ai-agents.md`           |
| Unsure what an agent may write or do here (catch-all)                                         | `.handbook/conventions/rules/ai-agents.md`           |
| Bumping a dependency or runtime version, or naming things                                     | `.handbook/conventions/rules/engineering.md`         |
| Labeling a pull request                                                                       | `.handbook/conventions/reference/labels.md`          |
| Something already went wrong — a leak, a bad push, a weakened check                           | `.handbook/conventions/reference/agent-incidents.md` |
| Asked to change a convention, or told a rule seems wrong                                      | `.handbook/conventions/background/`                  |

`.handbook/conventions/background/` is rationale, not instructions. Read it before proposing a
rule change — the current rule is usually the considered outcome of the argument being
reopened — and skip it otherwise.

## Itrium projects

This is one of Itrium's projects, so Itrium's part of the handbook applies on top of the
conventions above.

| Doing this                                                 | Read                              |
| ---------------------------------------------------------- | --------------------------------- |
| Writing prose, comments or names, or building an interface | `.handbook/itrium/engineering.md` |
| Choosing colors, or designing anything visual              | `.handbook/itrium/brand.md`       |
| Wondering why a cross-project technology choice was made   | `.handbook/itrium/decisions/`     |

## This repository

Felterra: Deskmate, a desktop companion: Tompel, from Felterra: Tall Order, sits on top of the
other windows, stomps his paws along when the user types (harder the faster they go), and keeps
timers and break reminders. Tauri 2 with a SvelteKit (static adapter, TypeScript) frontend, and
a Rust backend. Free, open source, and private by design: `PRIVACY.md` is a promise, and the code
has to keep it.

- **The input listener sees only *that* a key or button went down.** `src-tauri/src/input/` is
  the only code that touches the keyboard or mouse, one file per system, calling each system's
  interface directly with no crate. Never read a key's identity, store input, or pass anything
  out of it but `Activity::Key` or `Activity::Click`. A change there updates `PRIVACY.md` in the
  same pull request.
- **Nothing reaches the network but the opt-in update check.** No HTTP client, no updater, no
  analytics. The one outside address the CSP in `tauri.conf.json` allows is GitHub's API, for
  `src/lib/updates.ts`, which asks only when the user has switched it on and never follows
  anything in the answer. Links open in the user's browser, from the fixed list in
  `src-tauri/src/links.rs`.
- **Tompel is drawn in code** (`src/lib/art/tompel.ts`), in the colors listed there and no others;
  `tests/art.test.mjs` fails on any other. After changing him, run `pnpm art` and look at
  `art/poses.png`, then `pnpm tauri icon art/icon.png` if his head changed.
- **What he does is `src/lib/behavior.ts`**, which knows only the time and what it's told, so it
  stays testable without a screen. Put new behavior there, with a test, not in the page.
- **Settings window colors come from `@itrium/palettes`.** Tompel's own window draws on the
  user's wallpaper, so his bubble uses his outline and fur colors, not the theme's.
- **TypeScript stays erasable** (no enums, no parameter properties, `.ts` in imports), so the
  tests run it with Node directly.

### Commands

| What | Command |
|---|---|
| Install | `pnpm install` |
| Run the app | `pnpm tauri dev` |
| Type-check the frontend | `pnpm check` |
| Test the art, behavior and colors | `pnpm test` |
| Build the frontend | `pnpm build` |
| Test the Rust side | `cargo test` (from `src-tauri/`) |
| Draw his poses and the icon source | `pnpm art` |

Before calling a change done, run `pnpm check`, `pnpm test`, `pnpm build`, and `cargo test` and
`cargo clippy` from `src-tauri/`, even for a change that only looks like it touches one side. The
Windows and Linux listeners only compile on their own systems; the Build workflow checks them.

### Environment gotchas

- `cargo` may not be on `PATH` in a non-interactive shell: run `. "$HOME/.cargo/env"` first.
- If `node` or `pnpm` resolves to a shell function instead of a binary, run
  `unfunction node npm npx pnpm; . "$HOME/.nvm/nvm.sh"`.
