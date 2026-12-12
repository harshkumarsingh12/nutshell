# Setup guide

Everything you need to go from a fresh laptop to your first pull request, on **macOS** and **Windows**.
About 15 minutes. If something breaks, check [Troubleshooting](#troubleshooting) first, then ask in the team chat.

---

## 1. Accept the repo invite

Open https://github.com/harshkumarsingh12/nutshell/invitations and click **Accept**. Until you do, you can't push
and issues can't be assigned to you.

---

## 2. Install the tools

| Tool | Version | Why |
|---|---|---|
| Git | any recent | version control |
| GitHub CLI (`gh`) | any recent | issues and PRs from the terminal |
| **Bun** | **1.4.5** (see `.bun-version`) | runs all our code: install, tests, scripts |
| Node.js | ≥ 22.14 | only to run TrueForge |
| Python | ≥ 3.10 | only to run the buggy libraries we test |

We use **Bun only** for our code. Do not use npm, npx, yarn or pnpm in this repo.

### macOS

Install [Homebrew](https://brew.sh) first if you don't have it, then in Terminal:

```bash
xcode-select --install                     # Git (skip if `git --version` already works)
brew install gh node python@3.12
curl -fsSL https://bun.sh/install | bash -s "bun-v1.4.5"
```

Close and reopen Terminal so `bun` is on your PATH.

### Windows

Open **PowerShell** (not as admin) and run:

```powershell
winget install --id Git.Git -e
winget install --id GitHub.cli -e
winget install --id OpenJS.NodeJS.LTS -e
winget install --id Python.Python.3.12 -e
powershell -c "iex \"& {$(irm https://bun.sh/install.ps1)} -Version 1.4.5\""
```

Then:

1. **Close and reopen PowerShell** (in VS Code, restart the whole editor).
2. Turn off the fake Python from the Microsoft Store: Start → *Manage app execution aliases* → switch **off**
   `python.exe` and `python3.exe` (App Installer).
3. If `bun` is still not found, add it to your PATH, then reopen PowerShell:
   ```powershell
   [Environment]::SetEnvironmentVariable("Path", [Environment]::GetEnvironmentVariable("Path", "User") + ";$env:USERPROFILE\.bun\bin", "User")
   ```

### Check everything (both OSes)

```bash
git --version
gh --version
bun --version        # 1.4.5
node -v              # v22.14 or higher
python --version     # 3.10 or higher (macOS: python3 --version)
```

---

## 3. Set your Git identity and log in to GitHub

Use your own name and your GitHub **noreply** email. Find it at https://github.com/settings/emails (it looks like
`12345678+yourname@users.noreply.github.com`).

```bash
git config --global user.name "Your Name"
git config --global user.email "12345678+yourname@users.noreply.github.com"
gh auth login        # GitHub.com → HTTPS → Login with a web browser
```

---

## 4. Clone and set up the repo

```bash
gh repo clone harshkumarsingh12/nutshell
cd nutshell
bun scripts/setup.ts
```

`setup.ts` installs dependencies from the lockfile and turns on our Git hook (it blocks AI co-author trailers in
commit messages).

Run the checks. All three must pass:

```bash
bun run lint
bun run typecheck
bun test             # passes, plus many "todo" tests: those are the work still to do
```

Try the CLI:

```bash
bun core/src/cli.ts --help
```

---

## 5. Create your `.env`

```bash
cp .env.example .env              # macOS
Copy-Item .env.example .env       # Windows PowerShell
```

Most people only need `.env` if they run `guard` or the full agent. For engine work (signature, reduce, bisect,
flake, brief) you can skip it.

| Variable | What to put | Who needs it |
|---|---|---|
| `TRUEFORGE_URL` | leave `http://localhost:8790` | anyone running TrueForge |
| `MODEL_PROVIDER_API_KEY` | a **free** key: [OpenRouter](https://openrouter.ai/keys) (`:free` models), [Groq](https://console.groq.com/keys) or [Gemini](https://aistudio.google.com/apikey) | anyone running the agent |
| `DAYTONA_API_KEY` | [app.daytona.io](https://app.daytona.io) → Keys, scopes `write:sandboxes`, `write:snapshots`, `manage:secrets` | anyone running the agent |
| `GITHUB_TOKEN` | fine-grained PAT, **only our 3 forks**, permission **Issues: Read and write** only. Get it from Harsh or make one at https://github.com/settings/personal-access-tokens/new | `guard` only |
| `ALLOWED_TARGET_REPOS` | the 3 forks as `owner/name,owner/name,owner/name`. **Never an upstream repo.** Empty = guard refuses all writes | `guard` only |
| `GUARD_PORT` | leave `8800` | `guard` only |

**Never commit `.env` and never paste keys in issues, PRs or chat.** `.env` is gitignored; check with
`git check-ignore .env` (it should print `.env`).

---

## 6. Daily workflow

1. **Pick your issue.** Filter by your label: `owner:harsh`, `owner:sumedha`, `owner:sikruti`, `owner:sristee`.
   The issue lists the spec IDs, acceptance criteria, dependencies and your reviewer.
2. **Read the spec** for those IDs in [`specs/001-nutshell/spec.md`](../specs/001-nutshell/spec.md).
3. **Branch from an up-to-date main:**
   ```bash
   git switch main
   git pull
   git switch -c feat/FR-05-tri-state-bisect     # feat/ fix/ docs/ chore/ + spec ID + short name
   ```
4. **Code + tests.** Turn the `test.todo("FR-xx: ...")` lines you implement into real `test(...)`. If you change
   `core/src/schemas.ts`, run `bun run contracts` and commit the result.
5. **Check before pushing:**
   ```bash
   bun run lint && bun run typecheck && bun test
   ```
   `bun run format` fixes most lint complaints automatically.
6. **Commit** with [Conventional Commits](https://www.conventionalcommits.org): lowercase subject, no full stop.
   ```bash
   git add -A
   git commit -m "feat(core): classify bisect steps as good, bad or skip"
   ```
   No `Co-authored-by:` lines for AI tools and no "generated with" text. The hook will stop you.
7. **Push and open a PR:**
   ```bash
   git push -u origin HEAD
   gh pr create --fill
   ```
   In the PR body: `Closes #<issue>`, the spec ID, and tick the checklist. The **PR title** must also be a
   Conventional Commit (it becomes the commit on main).
8. **Ask your reviewer** (named in the issue) to review. Merge once CI is green.

Rules that matter on deadline day:

- Every number in docs, deck or output gets a label: `[DESIGN]`, `[TARGET]` or `[MEASURED]`
  ([why](epistemic-labels.md)).
- Never push to, comment on or open issues in an upstream open-source repo. Only our forks.
- `main` is protected: PRs only, CI must pass.

---

## 7. Running the services (when your issue needs them)

Use separate terminals:

```bash
# guard MCP server → http://127.0.0.1:8800/mcp
bun guard/src/server.ts

# TrueForge UI → http://localhost:8790
bunx @truefoundry/trueforge@0.189.0
```

### Read-only intake bootstrap (#18, NFR-03)

Use the [0.189.0 API](https://github.com/truefoundry/trueforge/blob/v0.189.0/docs/openapi.json)
and a trusted local TrueForge instance. From the repo root, preview with a full lowercase
commit SHA that is available on GitHub. Preview is offline and needs no keys.

```bash
bun scripts/bootstrap-trueforge.ts --sha <commit> --dry-run
bun scripts/bootstrap-trueforge.ts --sha <commit> --apply
```

Only run `--apply` after setting `MODEL_PROVIDER_API_KEY` to a Groq key and
`GITHUB_READ_ONLY_TOKEN` to a separate fine-grained PAT with read-only Issues and Contents
on the target forks. Never supply guard's write token. The script rejects a matching
`GITHUB_TOKEN` but cannot verify token scopes. Apply stores credentials in local TrueForge.
Use `http://localhost:8790` or an HTTP loopback origin on your trusted port.

Apply configures `nutshell-groq` (openai/gpt-oss-20b), `nutshell-github` using the
[pinned catalog endpoint](https://github.com/truefoundry/trueforge/blob/v0.189.0/packages/trueforge/catalog/mcp-catalog.yaml),
SHA-pinned `nutshell-` skill settings and the separate `nutshell-intake` agent.
It creates absent settings and updates matching names, including credentials. Reserve those
names for bootstrap. After a partial failure, correct the error and rerun the same command.
Open **Agents** and select **nutshell-intake**. Tools are restricted to `@read-only`.

Gate 1 blocked localhost guard registration. Publishing is disabled. The **non-isolated local runner**
is a separate manual step for reviewed inputs only. Skills require sandbox execution, so the agent
has no attached skills. The preview includes an inactive Daytona build pinned to the supplied SHA
and repo Bun version. Its domain list is [DESIGN] only. Build hosts, sandbox operation, and live
end-to-end setup remain unverified. Apply never provisions Daytona.

---

## Schedule (IST, 12 Dec 2026)

| | Time |
|---|---|
| M0 Setup + Gate 1 | 04:00 |
| M1 Core engine | 10:00 |
| M2 Integration + Gate 2 | 13:59 |
| **Code freeze** | **17:59** |
| **Upload** | **20:59** |
| Deadline | 23:59 |

---

## Troubleshooting

**`bun: command not found` / `bun is not recognized`**
Reopen your terminal. Windows: run the PATH command in [step 2](#windows). macOS: run `source ~/.zshrc` or check that
`~/.bun/bin` is in your `PATH`.

**Commit fails with `bun: not found` from the hook**
Same cause: Bun isn't on the PATH that Git sees. Fix the PATH and restart your terminal or editor.

**Commit rejected: "forbidden attribution"**
Your message has an AI co-author trailer or "generated with" text. Remove it and commit again. If an editor or tool
adds it automatically, turn that off.

**`bun install --frozen-lockfile` fails: lockfile out of date**
Someone changed `package.json` without committing `bun.lock`. Run `bun install` and commit `bun.lock` in your PR.

**`python` opens the Microsoft Store (Windows)**
Turn off the app execution aliases ([step 2](#windows)), then reopen PowerShell.

**`python` not found but `python3` works (macOS)**
Normal on macOS. Use `python3`.

**PowerShell says running scripts is disabled**
Run once: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

**Lint fails on files you didn't touch**
Run `git pull` on main and rebase your branch: `git switch main && git pull && git switch - && git rebase main`.

**Push rejected to `main`**
`main` is protected. Push a branch and open a PR (step 6).

**CI `pr-title` check fails**
Edit the PR title into `type: lowercase subject`, for example `fix(guard): roll back the comment when labels fail`.

**`gh` says you don't have permission**
You haven't accepted the invite yet (step 1).
