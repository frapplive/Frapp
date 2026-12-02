# Agent box

The supervisor that runs Claude Code agents on Frapp's always-on box, and the hub channel each agent loads. Slice 1 of the developer console (epic [#6608](https://github.com/frapplive/Frapp/issues/6608), issue [#6623](https://github.com/frapplive/Frapp/issues/6623)).

It is not a workspace. It runs with [Bun](https://bun.sh) on the box and installs from this folder's own lockfile, like `tools/desktop-release`.

## What it does

- **Accounts.** Each Claude account gets its own sign-in folder (`CLAUDE_CONFIG_DIR`), so several accounts run at once on one machine. Sign-in and re-authentication run `claude auth login` in a tmux window; the sign-in link and the code box are read and typed through the supervisor.
- **Sessions.** Each session is one interactive Claude Code in its own tmux window, in auto mode, with its own hub port (8800 to 8899) and its own token.
- **Hub channel** (`src/channel.ts`). A [channel](https://code.claude.com/docs/en/channels-reference.md) MCP server, loaded with `--dangerously-load-development-channels server:hub`. Every message carries a fixed envelope (`msg_id`, `from`, `trust`, `kind`, `issue`, `expects`; only `trust="staff"` messages are instructions); Claude answers through the `hub_reply` tool with fixed fields (state, answer, issue, branch, blocker, next). It also relays permission prompts (Claude Code 2.1.234 and later), so a prompt can be answered from the console.
- **Hooks**, passed with `--settings`, report each session's state: working, idle, waiting on permission, ended.
- **Storage** is one SQLite file (`~/.agent-box/box.db`). **Live updates** stream over a WebSocket.
- **Console** (`src/console.ts`, `src/ui/`). The web app people use: the agent board, messages, permission prompts with Allow and Deny, accounts and re-authentication, and a terminal view for the dialogs that don't relay. It keeps its own sign-ins and audit log in `~/.agent-box/console.db`.

## How the pieces fit

```
browser ──https──> Caddy :443 ──> console 127.0.0.1:8080 ──> supervisor 127.0.0.1:8787 ──> tmux: one Claude Code per session
                                  (sign-in, audit,            (admin token, SQLite,         └─ hub channel 127.0.0.1:88xx
                                   allowlisted calls)          WebSocket)                      └─ hooks ──> supervisor
```

Only Caddy listens on a public port. The supervisor listens on `127.0.0.1:8787` only; every admin call needs the token in `~/.agent-box/admin-token` (created on first start, mode 0600), which only the console and the `box` CLI read. Each session's hooks and channel use that session's own token.

## Signing in to the console

- **GitHub**, for everyone on the list. Make a GitHub OAuth app whose callback is `<public url>/auth/github/callback`, and put its ID and secret, the public URL and the allowed logins in `~/.agent-box/console.env` (see `deploy/agent-box-console.service`).
- **A one-time link** made at the box, good for 10 minutes: `bun src/console.ts link <github-login>`. This is how the first person gets in before GitHub sign-in is set up.

Every change made through the console (messages, permission answers, sessions started or stopped, sign-ins) is in the `audit` table with who, when and from where.

Until the box has a public name, reach the console through an SSH tunnel: `gcloud compute ssh frapp-console-box --zone us-east4-a --tunnel-through-iap -- -N -L 8080:127.0.0.1:8080`, then open `http://localhost:8080`.

## Set up on the box

Needs Bun, tmux, curl and Claude Code 2.1.234 or later. The org of every account must have Channels turned on.

```bash
# once: this folder on the box, and its dependencies
git clone --depth 1 https://github.com/frapplive/Frapp.git ~/frapp && cd ~/frapp/tools/agent-box && bun install --frozen-lockfile
# run the supervisor and the console as services that restart and start at boot
mkdir -p ~/.config/systemd/user && cp deploy/*.service ~/.config/systemd/user/
loginctl enable-linger "$USER" && systemctl --user daemon-reload && systemctl --user enable --now agent-box-supervisor agent-box-console
alias box='bun ~/frapp/tools/agent-box/src/cli.ts'
```

On a machine that faces the internet, install [Caddy](https://caddyserver.com/docs/install) and use `deploy/Caddyfile`.

## Use it

```bash
box add-account frapp-live
box login frapp-live            # then: box screen login-frapp-live   (open the link, sign in)
box keys login-frapp-live '<code>' Enter
box accounts                    # "signed in"
box start frapp-live alpha "Say hello on the hub, then wait."
box screen alpha-1a2b           # first launch: the development-channel and folder-trust dialogs
box keys alpha-1a2b '' Enter    # answer them (they don't relay)
box say alpha-1a2b "Where are you and what is next?" status
box watch                       # live: states, replies, permission prompts
box allow alpha-1a2b abcde      # approve a permission prompt
box stop alpha-1a2b
```

`box` with no arguments lists every command.

## Known limits

- Agents run as the same Unix user as the supervisor, so an agent could read another session's token from disk or `/proc`. Agents get their own user before they get GitHub write access.
- The development-channel flag asks for a confirmation on each launch, and folder trust asks once per folder per account. Neither relays. Publishing the hub as a plugin on the org's `allowedChannelPlugins` removes the first.
- A message that arrives while Claude is mid-turn waits for the turn to end (channel behaviour).
