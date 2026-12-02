# Agent box

The supervisor that runs Claude Code agents on Frapp's always-on box, and the hub channel each agent loads. Slice 1 of the developer console (epic [#6608](https://github.com/frapplive/Frapp/issues/6608), issue [#6623](https://github.com/frapplive/Frapp/issues/6623)).

It is not a workspace. It runs with [Bun](https://bun.sh) on the box and installs from this folder's own lockfile, like `tools/desktop-release`.

## What it does

- **Accounts.** Each Claude account gets its own sign-in folder (`CLAUDE_CONFIG_DIR`), so several accounts run at once on one machine. Sign-in and re-authentication run `claude auth login` in a tmux window; the sign-in link and the code box are read and typed through the supervisor.
- **Sessions.** Each session is one interactive Claude Code in its own tmux window, in auto mode, with its own hub port (8800 to 8899) and its own token.
- **Hub channel** (`src/channel.ts`). A [channel](https://code.claude.com/docs/en/channels-reference.md) MCP server, loaded with `--dangerously-load-development-channels server:hub`. Every message carries a fixed envelope (`msg_id`, `from`, `kind`, `issue`, `expects`); Claude answers through the `hub_reply` tool with fixed fields (state, answer, issue, branch, blocker, next). It also relays permission prompts (Claude Code 2.1.234 and later), so a prompt can be answered from the console.
- **Hooks**, passed with `--settings`, report each session's state: working, idle, waiting on permission, ended.
- **Storage** is one SQLite file (`~/.agent-box/box.db`). **Live updates** stream over a WebSocket.

The supervisor listens on `127.0.0.1:8787` only. Every admin call needs the token in `~/.agent-box/admin-token` (created on first start, mode 0600). Each session's hooks and channel use that session's own token.

## Set up on the box

Needs Bun, tmux, curl and Claude Code 2.1.234 or later. The org of every account must have Channels turned on.

```bash
# once: this folder on the box, and its dependencies
git clone --depth 1 https://github.com/frapplive/Frapp.git ~/frapp && cd ~/frapp/tools/agent-box && bun install --frozen-lockfile
# start the supervisor in its own tmux session
tmux new-session -d -s box 'cd ~/frapp/tools/agent-box && bun src/supervisor.ts'
alias box='bun ~/frapp/tools/agent-box/src/cli.ts'
```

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
