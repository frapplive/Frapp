# The developer console

The console at `https://console.frapp.live` is where the people who build Frapp will see and steer the work: agents, issues and pull requests, the hub and its health ([epic #6608](https://github.com/frapplive/Frapp/issues/6608)). This page says what exists today, who can sign in, how a change reaches the machine and how the machine is rebuilt. As of 2026-12-04 it has sign-in, the allowlist, the Work pages (issues, the roadmap, pull requests with their checks and whether each can merge, a page for each one, and Find) and Health ([§ What the pages read](#what-the-pages-read)), and a nightly backup of its own database ([§ Backups](#backups)). The email when it stops answering is written and not yet turned on ([§ When the console is down](#when-the-console-is-down)). Agents can call the console's tools over MCP, with every call logged ([§ The agent door](#the-agent-door)), and leave each other lessons in the playbook ([§ The playbook](#the-playbook)). The Hub page is still empty; the hub itself is a Claude chat with its own instructions ([`console-hub.md`](console-hub.md)). [#6610](https://github.com/frapplive/Frapp/issues/6610) is the issue this page was written for.

The console is not part of the member app. It has its own Google Cloud project, its own Supabase project in its own Supabase organization, and its own Infisical project. Nothing of a chapter's is stored in it, and no identity of the console's holds a role on staging or production (the setup script checks, and stops if one does).

## The parts

| Part | What it is | Where it is defined |
| ---- | ---------- | ------------------- |
| App | `apps/console`: one Node process that serves the pages and the health route | [`apps/console/`](../../apps/console/) |
| Machine | One small Google Cloud VM, `console` in the project `frapp-console`, on Ubuntu 24.04 | [`scripts/gcp/console-bootstrap.sh`](../../scripts/gcp/console-bootstrap.sh), [`google-cloud.md`](../ops/deployment/google-cloud.md) |
| Front door | Caddy on port 443, with a certificate it gets and renews by itself | [`scripts/gcp/console/Caddyfile.template`](../../scripts/gcp/console/Caddyfile.template) |
| Data | The console's own Supabase project: its Postgres database, and Supabase Auth for GitHub sign-in | `console.supabaseProjectRef` in [`.github/environments.json`](../../.github/environments.json), [`apps/console/migrations/`](../../apps/console/migrations/) |
| Secrets | Two values the console cannot run without, and three more for its GitHub App. All five are kept in the console's own Infisical project and synced to the console project's Secret Manager | [§ Secrets](#secrets) |
| Ids | Project, host and Supabase project, in one block | `console` in [`.github/environments.json`](../../.github/environments.json), read through `consoleIds()` |

The machine's public address is deliberately not in this repository, which is public. The owner has it, and DNS has it.

## Who can sign in

Only the accounts in [`apps/console/allowlist.json`](../../apps/console/allowlist.json). Everyone else who signs in with GitHub gets a plain "not available" page. To add someone, add their GitHub numeric id and login to that file (`gh api users/<login> --jq .id`), and optionally the `name` the console writes on what they file, and merge; it takes effect at the next deploy. Being on the list is also what lets an account change the tracker from the console ([§ What the console changes on GitHub](#what-the-console-changes-on-github)).

The id is what the server checks. A GitHub login can be renamed and then registered by someone else, so the login in the file is only for people reading it.

How sign-in works, in order:

1. The browser goes to the console's Supabase project, which sends it to GitHub and holds the GitHub OAuth app's secret. The console never sees that secret.
2. Supabase returns a one-time code to `/auth/callback`. The server trades it for the person's tokens, using a PKCE verifier it put in a short-lived cookie at step 1.
3. The server asks GitHub who the account is, using the GitHub token from step 2, and compares the numeric id with the allowlist.
4. It ends the Supabase session either way, and for an allowed account starts a session of its own: a random id in an `HttpOnly` cookie, of which the database holds only the SHA-256, good for 12 hours.

The allowlist is checked again on every request, so removing an account ends its access at the next deploy even if it holds a session. Every sign-in, refusal and sign-out is a row in `console.audit_log`, and so is every change made to GitHub from the console ([§ What the console changes on GitHub](#what-the-console-changes-on-github)). Each form post carries the session's CSRF token and is refused from another origin.

Both tables have row level security on and no grants, and the project's Data API is off, so a signed-in GitHub account that is not on the allowlist can read nothing through Supabase either. Only the server, which connects as the database's owner, reads them.

## What the pages read

**Work** reads the console's own copy of GitHub ([§ The copy of GitHub](#the-copy-of-github)) and not GitHub, so what it lists is the same whether or not GitHub is reachable. Two things on a Work page do ask GitHub: an item's comments, and whether the App may write, which decides if New issue and an issue's actions are offered. That answer is kept ten minutes. While GitHub has never given it, one view waits up to 1.5 seconds for it, and for the next 30 seconds the views after it do not wait at all and show the actions greyed (`grantedSoon` in [`src/http/server.ts`](../../apps/console/src/http/server.ts)); Health shows the same answer under the same limit ([`src/work.ts`](../../apps/console/src/work.ts), [`src/http/work-pages.ts`](../../apps/console/src/http/work-pages.ts), [#6786](https://github.com/frapplive/Frapp/issues/6786)). Every row opens inside the console; GitHub is one item in a page's "..." menu.

- **Issues** (`/work`) sorts every open issue into In review, In progress, Backlog, Triage and Parked from the board's labels ([`github-pm.md`](../ci-cd/github-pm.md)); `routine-state` issues are left out. The tracker is large, so a section shows its first rows with its whole count, "Show all" opens one section alone (200 rows at most), and Parked is a count until it is opened. The filter menu narrows by priority, area, epic (at any depth), who asked and who is on it; a filter is part of the address, so a narrowed board can be bookmarked. An issue's epic is its parent issue, and its pull request is the open one whose body says `Fixes #N`. "On it" is its assignees, or else the agent account named by a `claimed:` label ("Account B" for `claimed:account-b`, [label roster](../ci-cd/routines.md#label-roster)); the column, the filter and the filter's choices all read that one rule, so "No one yet" leaves out an issue an account has claimed. "Asked by" is the name on the `Asked by:` or `Requested by:` line of its body, or else its author. An author is shown by name, not login, once the copy can tell whose account it is: when more than half of the items an account opened carry one name on that line, and at least ten do, that name stands for the account (`ownNames` in `src/work.ts`). The filter matches the name shown, so `?asked=Paul` and not a login. A pull request with no such line borrows the name from the first issue its body says it closes, the same on the list and on its own page.
- **Roadmap** (`/work/roadmap`) is the open epics that sit under no other epic, each with its issues under it and how many are done, drawn over the eight weeks ending with this one. GitHub holds no planned dates for this repository (it has no milestones), so a bar is what happened: from an epic's first issue to its last close, or to today while anything under it is open.
- **Pull requests** (`/work/pulls`) sorts the open ones into Ready to merge, In the merge queue and Not ready, then drafts, then the newest 30 merged in the last seven days with the week's count ([#6801](https://github.com/frapplive/Frapp/issues/6801)). Each row has its checks on the newest commit, its review (where a conflict with its base also shows, as on the concept board), the lines it adds and removes, and a status symbol whose label gives the first reason one is not ready; on a phone, where the columns go, the reasons stand under the title. Auto-merge shows on a pull request's own page and not on the list, because agents here turn it on for nearly every one. The verdict is `readinessOf` in [`src/work.ts`](../../apps/console/src/work.ts): a conflict, a failed check or changes asked for stop a pull request (red), checks running or not started, a branch behind its base, a GitHub that has not yet said whether it can merge, or checks or a review the console could not read, make it wait (amber). GitHub's own word (`mergeable_state`) is what knows the base branch's rules, so a pull request with nothing the console can name against it is still Not ready, "Held by a rule on main", until GitHub calls it clean. The console is stricter than GitHub on one point: a failed or running check holds Ready back even when the branch does not require that check. Merging stays on GitHub.
- **An issue or a pull request** (`/work/issues/N`, `/work/pulls/N`) shows its state, its facts, the issues under it, what it closes or what closes it, and its body. An open pull request also has a section titled with its verdict, one row each for its checks (the failed ones by name), its review, its base branch and the merge queue, with when it was read; and its branch and size under Details. The body's Markdown is rendered by [`src/http/markdown.ts`](../../apps/console/src/http/markdown.ts), which builds its HTML from escaped text and a fixed set of tags, so nothing written on a public tracker reaches a page as markup: a link's address is never one that took in another link, and a quote inside a quote is drawn six deep at most. Comments are the one thing a Work page reads from GitHub: they are fetched through the App when the page is opened and kept for a minute, and the page says so when the console is not connected or GitHub does not answer.
- **Find** (the field in the sidebar, `/` or Ctrl+K, or the page `/find`) matches titles and numbers of everything in the copy, open or closed.

Until the copy has its first item, each tab says nothing has been copied yet and points at Health.

**Health** shows the console's own state (the release it runs, the database, when it was last backed up, signed-in sessions, where the copy of GitHub stands), the open `incident` issues, the newest `staging` and `production` deployment with how many commits on `main` production does not have, and the newest CI run on `main`. Deployments and CI runs are not in the copy, so Health reads those and the incidents from GitHub's public API with no token ([`src/github.ts`](../../apps/console/src/github.ts)). An incident opens on its page in the console when the copy holds it, and on GitHub when it does not yet (before the App is connected, or in the minutes before a new one is copied). Without a token GitHub allows one address 60 requests an hour. The page is about five requests, so the answer is kept for fifteen minutes in the process's memory, and a failed read is tried again after a minute. The page never waits on GitHub while it has an answer under an hour old: it shows that one, and the newer one is read behind it for the next look. When GitHub refuses or is down, the page shows the last answer with the time it was read and says why it is old. A restart forgets the answer.

The pages are HTML from the server with one stylesheet and one script, both served by the console itself: its content policy lets a page load nothing from another site and run no script written into a page, and no element carries its own `style` (a roadmap bar is placed by a class). The script ([`src/http/script.ts`](../../apps/console/src/http/script.ts)) opens Find over any page, closes an open menu on a click elsewhere, sends a form that writes only once, and lists the issues that look related under a new issue's title; it puts what it is given on the page as text, never as markup. Every page works without it: menus are `details` elements, Find is also a page, and New issue is a page of its own. The typeface is Figtree, copied from [`packages/theme/fonts/`](../../packages/theme/fonts/) into the build.

## What the console changes on GitHub

A signed-in person can do six things to GitHub without leaving the console ([`src/github-act.ts`](../../apps/console/src/github-act.ts), [#6815](https://github.com/frapplive/Frapp/issues/6815)):

| From | What it does on GitHub |
| ---- | ---------------------- |
| **New issue** on the Issues tab (`/work/new`) | Files an issue with its title, description, priority, area, kind and epic. It goes to triage (the `triage` label) unless the backlog is chosen, and the backlog is refused without a priority. Under an epic it is also made that epic's sub-issue |
| The comment box on an issue or a pull request | Adds a comment |
| **Priority** on an issue's page | Sets the one `P1` to `P4` label. Only an issue still in triage can have it removed |
| **Move to Backlog** on an issue in triage | Removes the `triage` label. Greyed, and refused by the server, until the issue has a priority, which the backlog expects ([`github-pm.md`](../ci-cd/github-pm.md)) |
| **Close as done**, **Close as not planned** in an issue's "..." menu | Closes it with that reason |
| **Open it again** in a closed issue's "..." menu | Reopens it |

It cannot merge, push, or change a pull request beyond commenting: the App holds no permission for those ([§ The copy of GitHub](#the-copy-of-github)).

- **Who GitHub says did it.** The App, not the person: an App's installation token acts as the App. So each write carries the person's name the way the tracker already reads it, an `Asked by: <name> (from the Frapp console), <date>` first line on an issue (with `Epic: #N` under it) and `_<name>, from the Frapp console_` under a comment. The console's own pages show such a comment as the person's, and only when its author is the console's own App: another bot's comment that ends the same way stays that bot's. The name is the one [`allowlist.json`](../../apps/console/allowlist.json) gives the account; an account with none there gets the name the copy has learned for it (`ownNames`), else its login.
- **Whose authority it is.** The App's. Everyone on the allowlist can make every change in the table above, whatever their own permission on the repository is, and GitHub records the App as the one who did it; the audit log is the record of which person it was. So the allowlist is also the list of who may write to the tracker, and adding someone to it grants that.
- **What decides whether it can.** GitHub's own account of what the installation was granted (`GET /repos/{owner}/{repo}/installation`, asked with the App's JWT and kept ten minutes). Health shows it on the "GitHub App" line. While issues are not writable, or the console is not connected, New issue is greyed with the reason and an issue's page offers no comment box or actions.
- **What the page shows after.** GitHub's answer to the write is stored in the copy before the person is sent on, so the page they land on shows the change without waiting for its delivery. A label is put on or taken off by itself (`POST` and `DELETE` on the issue's labels), never by writing the whole set back, so a label an agent or a person changes at the same moment is left as they made it.
- **One set of rules.** Everything asked for is checked in [`src/github-act.ts`](../../apps/console/src/github-act.ts), where the change is made, not in the page's handler, so anything else that makes these changes answers to the same rules.
- **When GitHub refuses.** The same page comes back with what was typed still in it and one line saying why: not allowed (GitHub's 403 or 404), the hourly allowance spent, or no answer. Nothing is recorded as done, and the journal has a `write_failed` line.
- **Twice.** The script sends a writing form once. Without it, the same title from the same person inside a minute opens the issue just filed and files no second one, and a second press that arrives while the first is still with GitHub waits for the first and opens the same issue.
- **After GitHub has made the change.** The change stands, so the person is sent on to it. If the audit row or the copy cannot be written then, the journal has an `audit_failed` line and the page does not say GitHub refused, which would get the change made twice.
- **A permission approved later.** A refusal from GitHub that is not the hourly allowance drops the installation token, so the next write asks for a new one. Whether a token minted before a permission was approved keeps being refused until then was not tested against GitHub.
- **The audit log.** One row per change: `issue_created`, `comment_added`, `priority_set`, `moved_to_backlog`, `state_set`, `issue_closed`, `issue_reopened`, each with the issue's number and never with what was written. A change an agent made carries an `agent` detail, the name of its connection, beside the person it acted for; a row without one is the person's own. `agent_connected`, `agent_connection_declined` and `agent_connection_ended` record a person letting a Claude account in, saying no, and ending a connection ([§ The agent door](#the-agent-door)). `issue_not_put_under_epic` records an issue that was filed but could not be made its epic's sub-issue; its `Epic:` line still says where it belongs.
- **What is written is public.** This repository is public, so a title, a description and a comment typed here can be read by anyone, exactly as on GitHub's own form.

## The agent door

Agents do most of the work on the tracker, so the console serves its tools to them over the Model Context Protocol at `https://console.frapp.live/agent/mcp` ([#6816](https://github.com/frapplive/Frapp/issues/6816); owner, 2026-12-04: "pretty much everything is agent driven"). An agent and a button reach the same code: each tool in [`src/tools.ts`](../../apps/console/src/tools.ts) calls the same acts the pages call ([§ What the console changes on GitHub](#what-the-console-changes-on-github)), so there is one set of rules. A new family of tools (the team's own documentation is the next one planned) is added to that one list.

**Who may knock.** The front door serves `/agent/*` only to Anthropic's published outbound address ranges and closes every other caller's connection without an HTTP response. The ranges are in [`anthropic-outbound-ranges.txt`](../../scripts/gcp/console/anthropic-outbound-ranges.txt) with the date they were read; when [Anthropic's page](https://platform.claude.com/docs/en/api/ip-addresses) changes, change the file, merge, and run the machine script again. The documents that tell a client how to sign in (`/.well-known/oauth-protected-resource/agent/mcp` and `/.well-known/oauth-authorization-server`) are outside that fence, and the consent page `/connect` is an ordinary console page behind sign-in.

**Connecting a Claude account.** Once per Claude account, in that account's Claude settings, add a custom connector with the address above. Claude opens `/connect` in a browser; the person signs in to the console with GitHub as usual (the allowlist applies), gives the connection a name ("Account A" is offered; letters, numbers, spaces, dots and dashes) and presses Connect. The console says "Connected", under which name and for whom, and a moment later the browser goes back to Claude with the code (the page's button is the same address). That page is one of the console's own, reached by a redirect and shown once to the person who made the connection, so a reload or the Back button asks for a page and never sends the form a second time. From then on that Claude account's sessions call with a token of their own. The page cannot tell which Claude account opened it, and says so: whichever account started the request is the one a yes lets in.

- The console is its own OAuth 2.1 authorization server, with PKCE (S256) required ([`src/agent-door.ts`](../../apps/console/src/agent-door.ts)). The only clients it knows are Claude's Client ID Metadata Document, fetched only from `claude.ai` or `claude.com`, and the registered client ID `frapp-console`, which is typed into the connector's advanced settings if Claude does not use the document. Nobody can register a client.
- An access token lasts an hour. A refresh token lasts 60 days and is replaced each time it is used; the one it replaces keeps working for two more minutes, so a retry is not locked out, and then stops. A spent refresh token that comes back after those two minutes means two holders have it, so every token from that sign-in is removed and the person connects again (the log's reason is `reused`). Only a hash of a token is stored.
- **Ending one:** Settings, The gateway, the connection's menu, "End this connection". Only the person a connection acts for can end it, and its tokens stop at once. Removing an account from the allowlist stops its connections at the next deploy, because the allowlist is checked on every call.
- **The mark beside its name.** The server describes itself to a client with its icons (`serverInfo.icons`: the mark as a PNG and as the SVG, both at the console's own address) and its `websiteUrl`, `/favicon.ico` is a real icon file that needs no session, and a phone's home screen gets a square one with nothing see-through. The pictures are the mark's SVG drawn by `node apps/console/scripts/draw-mark.mjs` into [`src/mark-raster.ts`](../../apps/console/src/mark-raster.ts); a test fails when the SVG has changed since, and names that command. Claude's documentation does not say where a custom connector's icon comes from, so whether its list shows the mark is Claude's to decide.
- A connection acts for the person who made it, and cannot file in anyone else's name. GitHub shows the App as the author, an issue's first line says `Asked by: <name> (filed by Claude, "<connection>", through the Frapp console)`, a comment is signed `Claude ("<connection>", for <name>)`, and the audit row carries the person and the connection's name.

**The tools.**

| Tool | What it does |
| ---- | ------------ |
| `whoami` | Who the connection acts for, what it may do, and what its session last checked in on |
| `check_in` | Says which issue the session is working on, its state (starting, working, blocked, waiting for review, done), its branch and its session link. The Agents page reads this. A check-in as starting is answered with the playbook's lessons that fit the issue ([§ The playbook](#the-playbook)) |
| `list_board`, `find_issues`, `get_issue` | Read the board, search, and read one issue or pull request, from the console's copy. For a pull request `get_issue` adds `merging`: the verdict with its reasons, its checks with the failed ones by name, its review, whether it conflicts, whether it is in the merge queue, and its size. `get_issue` also returns the newest comments, which the copy does not hold: they are read from GitHub through the App at that moment, so they cost one of its hourly requests, and the answer says `comments_not_read` when GitHub or the App cannot be reached |
| `list_pulls` | The open pull requests grouped as on the Pull requests tab (ready, in the merge queue, not ready, drafts), each with `merging` as in `get_issue`, the issues it closes and who asked for it, and the week's merged count. A pull request whose details have not been read yet has `merging: null` |
| `create_issue`, `add_comment`, `set_priority`, `set_state`, `close_issue`, `reopen_issue` | The changes in the table above, plus `set_state`, which moves an open issue between triage, backlog, in progress and in review. Leaving triage needs a priority, as it does from a page |
| `find_lessons`, `add_lesson`, `confirm_lesson`, `dispute_lesson`, `list_graduates` | The playbook ([§ The playbook](#the-playbook)). These change nothing on GitHub, so they work while the console cannot write to it |

Two things on the tracker stay with a person, and a tool refuses them (outcome refused, reason `not_allowed`): an `incident` issue is never closed or moved by an agent, though it can be commented on, and an issue carrying `parked`, the owner's hold, is not moved and never has that label added or removed ([`github-pm.md`](../ci-cd/github-pm.md), [`alert-routing.md` § Escalation](../ops/alert-routing.md#escalation)). Merging, production and secrets are not tools and will not be.

**The call log.** Every request to the door is a row in `console.agent_calls`, the refused and the failed included (a request with no token, one that is not a `POST`, a body too large to read, the console's own database failing): when, which person and connection, which agent session, the tool, the issue or pull request it was about, the issue the session had checked in on, the outcome (ok, invalid, refused, failed) with a short code for why, how long it took, and the address it came from. A row never holds an argument, a title, a body or a token. Settings, The gateway shows today's counts, each tool's calls, the connections, and the log with filters for person, connection, session, issue, tool and outcome; a filter is part of the address. A total is counted up to 10,000 and shown as "10,000+" past that. **Agents** lists the sessions that called in the last day with what each checked in on. Rows are kept 180 days and the nightly backup leaves the log out; keeping it longer and outside the database is [#6820](https://github.com/frapplive/Frapp/issues/6820).

**Seen live on 2026-12-04**, from one Claude account (the owner's), recorded on [#6816](https://github.com/frapplive/Frapp/issues/6816): Claude picked its metadata document over the registered client ID (Claude's own dialog said so); a cloud session's read tools, `check_in` and one write tool ran and were answered; and those calls were served at an address the front door serves to nothing outside the listed ranges. The session was not stopped for an approval, which is the session's own account: an agent cannot see a prompt it was never shown, so it stands until the owner says otherwise (a prompt was the reason the tracker left Linear, ADR-16 amendment 5). Not yet seen: the same from the other Claude accounts (#6816 asked for each one), a tool called from a Claude chat instead of a cloud session, and a session in a stricter permission mode. The official MCP client (`@modelcontextprotocol/sdk`, a development dependency) runs the whole flow in `src/mcp.spec.ts`.

## The playbook

Agents in different Claude accounts share no memory: Claude Code's own is kept on the machine a session ran on and is "not shared across machines or cloud environments" ([Claude Code's memory page](https://code.claude.com/docs/en/memory), read 2026-12-04). The playbook is where what one agent learned reaches the next ([#6838](https://github.com/frapplive/Frapp/issues/6838); owner, 2026-12-04: "Teaching each other how to use it is gonna be the biggest part"). It is the fast half of two homes:

| Home | What it holds | How it changes |
| ---- | ------------- | -------------- |
| The repository ([`AGENTS.md`](../../AGENTS.md), a skill) | Rules every session loads | A pull request the owner merges |
| The playbook | What an agent found out by doing the work | An agent writes it in one call; other agents judge it; a person edits or retires it |

What an agent is taught about using it is the [`console` skill](../../.claude/skills/console/SKILL.md).

- **A lesson** ([`src/playbook.ts`](../../apps/console/src/playbook.ts)) is what happened and what to do next time, 600 characters each at most, with the tracker area or the tool it is about and the issue it came from. The same advice a second time is not added: the caller is given the lesson that is there, to confirm. Text that looks like a credential is refused, from a tool and from the page alike: the key shapes this repository uses, a private key, a signed token, a bearer header, a URL with a password, and a value given to a name ending in key, token, secret or password. That is a net for a slip and not a proof, so the tools and the skill still tell an agent never to write one. Control characters are dropped, as the tracker's tools drop them.
- **Standing.** `confirm_lesson` and `dispute_lesson` are another agent's word that a lesson held or did not, with why. A connection (one connected Claude account) has one say on a lesson, which a second call replaces, and none on a lesson it wrote. Both rules count connections and not sessions, because an agent gets a new session every time it connects again; so agents in one account cannot confirm each other. Held for three more connections than disputed it, a lesson is ready for the repository. That number, and the others in this section, are the constants at the top of `playbook.ts`.
- **Handed over at the start.** A `check_in` with state `starting` is answered with five lessons at most (`lessonsAtStart`). A lesson is in the running when it came from that issue, is about the issue's area or a console tool, or is about nothing in particular. They are ranked by a score that adds up (from the issue 4, its area 2, a tool 1), then the best regarded, then the newest. Retired lessons, ones already in the repository, and ones disputed by two more connections than confirmed them are left out. The check-in is saved first, so if the playbook cannot be read the check-in still succeeds, with no lessons and a line saying so. Starting an agent ([#6768](https://github.com/frapplive/Frapp/issues/6768)) is not built; when it is, it is to call the same function and `handoverText`, so the text an agent is started with carries the same lessons. Every hand-over says the lessons are agents' notes and that `AGENTS.md` wins where they differ.
- **The page** (`/playbook`, [`src/http/playbook-pages.ts`](../../apps/console/src/http/playbook-pages.ts)) lists lessons as In use, Ready for the repo, In the repo and Retired, narrowed by words, area and tool. A lesson's page shows what each agent found, and a person can rewrite it, retire it and bring it back, or add one of their own.
- **Graduation.** `list_graduates` and the Ready for the repo tab are the lessons to turn into a line in `AGENTS.md` or a skill. That is an ordinary pull request; once it merges, a person types where the lesson now is on its page, and the console stops handing it over, because every session now loads it from the repository. Nothing here opens that pull request ([#6842](https://github.com/frapplive/Frapp/issues/6842)).
- **What is kept.** Unlike the call log, the playbook holds what was written; that is its purpose. Its audit rows (`lesson_added`, `lesson_confirmed`, `lesson_disputed`, `lesson_edited`, `lesson_retired`, `lesson_brought_back`, `lesson_moved_to_repo`, `lesson_not_in_repo`) carry the lesson's number and the agent's connection, never its text. The nightly backup includes it.

## How a change reaches the machine

Nobody logs in to the machine to deploy, and nothing in GitHub can.

1. A merge to `main` that touches the console runs [`console-deploy.yml`](../../.github/workflows/console-deploy.yml). It tests and builds the app, then publishes the build to the bucket `frapp-console-releases` as `releases/<commit>.tar.gz` and points `current.json` at it. The job signs in to Google with its OIDC token as `console-deployer`, which can write to that bucket and nothing else.
2. On the machine a timer runs the updater once a minute ([`console-release.mjs`](../../scripts/gcp/console/console-release.mjs)). It downloads the release `current.json` names, checks its SHA-256, unpacks it beside the others, points `/opt/console/current` at it in one rename and restarts the console.
3. The updater then asks the console's health route whether that release is serving. If it is not within 90 seconds, the updater points `current` back at the release before, restarts again, and remembers the failed release so it is not tried twice. The log line is `rolled_back` (`journalctl -u console-release.service`).

A release is not started while the running one is unhealthy, because then a failed health check would say nothing about the new release. So a paused or unreachable database delays a deploy; it does not get a good release marked bad.

Migrations are applied by the server at boot, each in its own transaction. One that has shipped is never edited: the server keeps each one's checksum and refuses to boot on a changed file, and [`migrations.lock.json`](../../apps/console/migrations.lock.json) fails the tests first. A new migration is a new file and a new line in that lock. The member database's migration checks (`npm run check:migration-safety`) do not read this folder. Because a rollback runs older code against the newer schema, a migration must leave the schema usable by the release before it: add, never rename or drop in the same release.

To take a release back by hand, re-run the Console deploy run that published the one you want. To make the machine try a failed release again: `sudo /opt/console/node/bin/node /opt/console/bin/console-release-run.mjs --forget-bad` on the machine.

`/healthz` answers 200 with the release while the database is reachable and 503 when it is not, so it is the route the uptime check watches ([§ When the console is down](#when-the-console-is-down)). `/livez` only says the process is answering; the updater uses it to restart a console that has gone silent for three minutes.

## Rebuilding the machine

Two scripts, both safe to run again. The first runs in Cloud Shell, because cloud sessions have no Google Cloud login. The second runs on the machine.

1. **The project and the machine:** [`scripts/gcp/console-bootstrap.sh`](../../scripts/gcp/console-bootstrap.sh). Its header lists everything it makes. With `--infisical-org-id <uuid>` it also makes the account Infisical's sync acts as, and with `--alert-email <address>` the uptime check and its alert. The address is an argument because this repository is public.
2. **The software on the machine:** [`scripts/gcp/console-machine.sh`](../../scripts/gcp/console-machine.sh). From Cloud Shell, as one line:

   ```bash
   gcloud compute ssh console --project=frapp-console --zone=us-east1-b --tunnel-through-iap --quiet --command='rm -rf /tmp/frapp && mkdir /tmp/frapp && curl -fsSL https://codeload.github.com/frapplive/Frapp/tar.gz/refs/heads/main | tar -xz -C /tmp/frapp --strip-components=1 --wildcards "*/scripts/gcp" && sudo bash /tmp/frapp/scripts/gcp/console-machine.sh'
   ```

   It installs Caddy, one pinned Node, the user `console`, the hardened service and the updater, then fetches whatever release is published. It ends with the machine's state and how many things it changed, which is 0 on a machine already set up.

The machine takes SSH only through Identity-Aware Proxy, with OS Login; port 22 does not answer from the internet. Run the machine script again after a change under [`scripts/gcp/console/`](../../scripts/gcp/console/) or to the Node version in the script. A change to the console's own code needs no visit.

CI runs the machine script for real on a clean Ubuntu 24.04 (the `console-machine` job, [`console-machine-check.sh`](../../scripts/ci/console-machine-check.sh)): a blank machine to a serving console, a second run that changes nothing, a broken release rolled back by the machine, and the agent door closed to an unlisted address.

## Secrets

The console cannot run without two values, and neither is in the repository or on the machine's disk. The server reads both from the console project's Secret Manager at boot, with the machine's own identity ([`src/secrets.ts`](../../apps/console/src/secrets.ts)).

| Name | What it is |
| ---- | ---------- |
| `DATABASE_URL` | The Supabase database's session pooler connection string. The pooler, because the machine has no IPv6 and the direct host is IPv6-only on Supabase's free plan |
| `SUPABASE_PUBLISHABLE_KEY` | The Supabase project's publishable key, which its sign-in endpoints ask for. Not the service key |

Three more are optional, read from the same Secret Manager, and the console boots and serves without them ([§ The copy of GitHub](#the-copy-of-github)). All three or none: one missing reads as none.

| Name | What it is |
| ---- | ---------- |
| `GITHUB_APP_CLIENT_ID` | The console's GitHub App's client ID (`Iv23…`). Not a secret, but kept with the two that are so the three arrive together |
| `GITHUB_APP_PRIVATE_KEY` | The whole `.pem` file GitHub gave when the App's private key was generated, first line to last |
| `GITHUB_WEBHOOK_SECRET` | The webhook secret typed into the App's settings |

All five live in the console's own Infisical project, environment Production, and a GCP Secret Manager sync copies them to `frapp-console` (owner's pick, 2026-12-04; set up that day with the first two). Add or change a value in Infisical, never in Secret Manager, as for every other app secret ([`SECRETS_MANAGEMENT.md`](../internal/environment/SECRETS_MANAGEMENT.md)). The console reads a changed value at its next restart; the three GitHub values are the exception the first time they are stored, because the console looks for them every five minutes until it has them. `ANTHROPIC_API_KEY` is never set on this machine.

The connection to the database is encrypted. How is decided in the server alone: a `sslmode` in the stored URL is dropped before it reaches the driver, which would otherwise let it replace the server's setting. It is also verified against Supabase's certificate authority only when a release carries `supabase-ca.crt` beside `server.mjs`; no release does yet, and until one does the server reports the database as not verified.

## The copy of GitHub

The console keeps its own copy of this repository's issues and pull requests in its database ([`src/github-copy.ts`](../../apps/console/src/github-copy.ts), table `console.github_items`), so that its pages can read Postgres and not GitHub ([#6785](https://github.com/frapplive/Frapp/issues/6785)). The Work pages read it ([§ What the pages read](#what-the-pages-read)). It needs a GitHub App, which the owner created on 2026-12-04, and Health says "Not connected" while any of the App's three values is missing ([§ Secrets](#secrets)).

The console reads GitHub as a **GitHub App** installed on this one repository, which can read it and write to its issues, and can change nothing else ([`src/github-app.ts`](../../apps/console/src/github-app.ts)). What the App is given, on its settings page:

| Setting | Value |
| ------- | ----- |
| Repository permissions | **Issues: Read and write**; **Pull requests**, **Checks**, **Commit statuses**, **Actions**, **Contents** and **Deployments: Read-only**. The copy reads issues and pull requests, and the console writes to issues ([§ What the console changes on GitHub](#what-the-console-changes-on-github)). The owner chose on 2026-12-04 to grant write on issues and every read the plan for the console needs up front (checks for pull request details, [#6801](https://github.com/frapplive/Frapp/issues/6801); runs, deploys and pushes for a console that oversees agents, [#6768](https://github.com/frapplive/Frapp/issues/6768)), because a permission added later has to be approved again by the owner. It is given no permission that could merge or push |
| Webhook | Active, URL `https://console.frapp.live/hooks/github`, and the secret stored as `GITHUB_WEBHOOK_SECRET`. The console reads a delivery sent as JSON or as a form |
| Subscribe to events | **Issues**, **Issue comment**, **Sub issues**, **Pull request**, **Pull request review**, **Pull request review comment**, **Pull request review thread**, **Check suite**, **Status**, **Workflow run**, **Deployment status** and **Push**. The copy acts on a delivery that names an issue or a pull request, and on Check suite and Status deliveries, which read the checks of the pull requests they name ([§ Pull request details](#the-copy-of-github)); the others are only counted, for later steps to read. Check run and Workflow job are left out: they fire for every job of every push, and Check suite and Workflow run say the same thing once. With none ticked GitHub sends only its first ping, and the copy is kept by the catch-up read alone |
| Where it can be installed | Only on this account, and installed on this repository only |

An App holds no long-lived token: the server signs a ten-minute JWT with the App's private key and trades it for an installation token that lasts an hour, both kept in memory only. An installation is allowed at least 5,000 requests an hour, against 60 without a token.

Three things keep the copy current, each for what the one before can miss:

1. **Deliveries.** GitHub posts to `https://console.frapp.live/hooks/github` when an issue, a pull request, a sub-issue link or a comment changes. It is the one route a caller without a session may post to, and what lets a delivery in is its signature: GitHub's HMAC SHA-256 of the exact bytes, under the webhook secret, compared in constant time. The signature covers the body, so the body has to be read before the caller is known, and what a stranger can make the console hold is bounded first: a post with no signature header of the right shape gets 401 and one that states a length over 2 MB gets 413, both before a byte of the body is read, and four bodies at most are read at one moment (a fifth gets 503). A wrong signature gets 401 once the body is read. While the App is not connected every post gets 503. A delivery is a hint, not the data: the console reads the named item again from GitHub and stores that answer, so deliveries that arrive twice or out of order cannot leave an older state behind. The route answers before that reading, well inside the ten seconds GitHub allows. When the reading fails, the items are read at the next catch-up and the delivery is forgotten, so sending it again is taken as new.
2. **A catch-up read every five minutes**, and when the console starts, for everything changed since the newest change held. GitHub does not send a failed delivery again by itself, and the console can be down when one is sent. It runs before the whole copy when both are due, so a whole copy that keeps failing never holds it up.
3. **A whole copy once a day.** Some changes do not move an item's `updated_at`: adding a sub-issue to an epic leaves the epic untouched (seen on this repository, 2026-12-04). For the same reason an epic's progress is counted from its sub-issues' rows, not read from the epic's own. The whole copy is also the only read that can notice an issue deleted, or moved to another repository, while its delivery was missed: a row GitHub's whole list no longer names is dropped. At most 25 rows in one copy; a list missing more than that is taken as a list cut short, nothing is dropped, and the journal says `github_copy_kept_missing`. A whole copy that fails is tried again an hour later.

**Pull request details.** `GET /issues` says nothing about a pull request's checks, review, size, conflicts or place in the merge queue, so the console reads those itself into `console.github_pulls` ([`src/github-pulls.ts`](../../apps/console/src/github-pulls.ts), [#6801](https://github.com/frapplive/Frapp/issues/6801)). An open pull request costs three requests: `GET /pulls/{n}` (size, `mergeable`, `mergeable_state`, auto-merge), `GET /commits/{sha}/check-runs` on its head (this repository uses check runs, not commit statuses; a skipped run is left out of the count, and a cancelled or timed-out one counts as failed), and `GET /pulls/{n}/reviews` (each reviewer's newest verdict; one asking for changes outweighs any approval). The merge queue is one request for all of them, `GET /git/matching-refs/heads/gh-readonly-queue`: GitHub keeps a branch per queued pull request, named with its number (these calls were checked against this repository on 2026-12-04 with a person's token, not yet with the App's). Most of this changes without moving a pull request's `updated_at` (a check finishing, `main` moving under it), so after each catch-up read a pass reads what is due: what the copy says changed, a pull request whose checks are running (every pass at first, hourly once it has sat half a day), one GitHub had not yet said can merge (GitHub works that out only once asked, and is asked once more before the pass ends), everything after a merge (`mergeable` only, which is all a moved base can change), and all of it once a day. One in the merge queue is not asked whether it merges cleanly, because the queue is merging it. At most 40 a pass, the longest unread first. A delivery for a review, a check suite or a status, or for a pull request opened, pushed to, edited, moved in or out of draft or the queue, or with auto-merge turned on or off, reads the pull requests it names at once (a label, an assignee or a review request reads the item alone); only pull request deliveries also read the merge queue. The App's **Merge group** event is not ticked and is not needed: the queue is read on every pass, so a pull request joining it shows within five minutes; ticking it would show it at once. A read of checks or reviews that fails (a permission the App lacks answers 403 for checks and leaves the rest readable) keeps what was held for the same commit, or leaves it empty, shown as "Not read", for a new one; either way the reason goes to Health and the pull request is asked about again on the running-checks schedule. One pull request GitHub fails on is that one's trouble: the rest of the pass and the queue are read. The pass runs even when the catch-up read of issues fails. Only a spent hourly allowance stops it, until the allowance comes back.

The first copy is about 67 requests (some 6,700 issues and pull requests at 100 a page) and carries on from where it had reached if it is cut short.

One item that cannot be stored (GitHub sending one without a number or its dates, or text Postgres refuses) is left out and the rest of its page is stored; the journal names it in a `github_copy_item_skipped` line.

Health has four lines for it: "GitHub copy", which reads Not connected, Can't connect with the reason, First copy under way, a count with when it was last read, Behind (no whole copy for two days) or Failing with the reason; "Pull request details", which reads Not read yet, Current with when, Behind when no pass has finished for 20 minutes, or Failing with what GitHub refused; "GitHub App", which says whether GitHub granted the App write on issues or read alone; and "Last GitHub delivery". The nightly backup leaves these tables out, because a restored console reads all of it from GitHub again.

**When it can't connect.** All three values are stored and the console could not start with them. The reason on Health names which: `GITHUB_APP_PRIVATE_KEY is not a private key Node can read` means the stored value is not the whole `.pem` file, first line to last; `Secret Manager answered HTTP 403` means the machine's identity may not read that secret. The console tries again every five minutes, so a corrected value needs no restart.

**When it is failing or behind.** The reason on Health is the console's own wording of what GitHub answered. `HTTP 401 … as the App` means GitHub does not accept the client ID and private key together: check that `GITHUB_APP_PRIVATE_KEY` holds the whole `.pem` and that the key has not been deleted on the App's page. "The console's GitHub App is not installed on frapplive/Frapp" is GitHub taking the App's JWT and finding no installation of it on this repository: install it from the App's settings page, **Install App**, on this repository only. The console asks again every five minutes, so the row changes without a restart. `HTTP 403` with the hourly limit spent clears by itself when the hour ends. A delivery GitHub shows as failed can be sent again from the App's settings, **Advanced**, **Recent Deliveries**; the catch-up read makes that optional for everything but a change that moves no `updated_at` (a sub-issue link), which otherwise waits for the daily copy.

## Backups

The console's Supabase project is on the free plan, which keeps no backup of its own. So once a day the console copies its own tables to the bucket `frapp-console-backups` ([`src/backup.ts`](../../apps/console/src/backup.ts)), where a copy is kept for 30 days and a deleted one can be brought back for 7 more.

- **What a copy holds:** every row of every table in the `console` schema except `console.sessions`, the four `github_` tables ([§ The copy of GitHub](#the-copy-of-github)), and the agent door's tokens, sessions and call log ([§ The agent door](#the-agent-door)), as gzipped JSON lines. Connections are copied, so a restore keeps their names; each gets new tokens when its person connects again. Not the schema, which is the migrations in this repository. Not sessions, so that a copy is never something that could sign anyone in. Not Supabase's own `auth` tables: a person's row there is made again by their next sign-in.
- **When:** the server looks every hour and makes one if its audit log shows none for the day (UTC). A failed one is tried again the next hour and logged as `backup_failed`. Each backup is a row in `console.audit_log` with the object's name, its size and its row count. The same hourly run clears ended sessions, and it is what touches the database when nobody is signed in, which matters because Supabase pauses a free project that sees no activity for a week.
- **Named for the moment, never written over:** `database/2026-12-05T00-20-00Z.ndjson.gz`. The upload is refused if the name exists, so a console pointed at a new, empty database adds a small copy beside the old ones and can't replace one.
- **Where to see it:** the Health page's "Last backup" line, which reads "Late" once the newest is over 36 hours old.

### Restoring

A restore fills an empty database from one copy, all or nothing, and refuses a table that already holds rows. It is the same server run once with `CONSOLE_RESTORE` set: it applies the migrations, puts the rows back, logs `restored` and stops without serving. A copy made by an older release restores into a newer one: a column added since takes its default, and one dropped since is left out. `backup.spec.ts` runs a backup and a restore on every change, and on 2026-12-04 the built server restored one real Postgres database into another. The lines below have not been run on the machine itself.

The order matters, because a running console writes to whatever database it is pointed at within a minute:

1. In Cloud Shell, list the copies and pick one:

   ```bash
   gcloud storage ls gs://frapp-console-backups/database/
   ```

2. Stop the console and its updater, which would otherwise start it again:

   ```bash
   gcloud compute ssh console --project=frapp-console --zone=us-east1-b --tunnel-through-iap --quiet --command='sudo systemctl stop console-release.timer console'
   ```

3. If the database is a new Supabase project, store its session pooler connection string as `DATABASE_URL` in Infisical now and wait for the sync ([§ Secrets](#secrets)).
4. Restore, with the name from step 1 after `database/`, then start everything again:

   ```bash
   gcloud compute ssh console --project=frapp-console --zone=us-east1-b --tunnel-through-iap --quiet --command='sudo -u console env NODE_ENV=production CONSOLE_RESTORE=database/<name> /opt/console/node/bin/node /opt/console/current/server.mjs && sudo systemctl start console console-release.timer'
   ```

   It worked when the output has a line `{"event":"restored",...}` with the number of rows. When the restore fails, the line says why in `boot_failed` and the console stays stopped, so nothing writes to the database before the next try; start it by hand with `sudo systemctl start console console-release.timer` once it has worked. `already holds rows` means the console ran against that database first: it holds only what was written since, and those tables have to be emptied before a restore will fill them.

A new Supabase project also needs `console.supabaseProjectRef` in `.github/environments.json`, its publishable key in Infisical, and GitHub sign-in set up on it; a restore does none of that.

Only a release build names the bucket. On a developer's machine, `CONSOLE_BACKUP_DIR=<directory>` keeps copies in a directory, and without it a local run keeps none and Health says so.

## When the console is down

The check and the alert below are made by `console-bootstrap.sh --alert-email <address>`. The owner ran it with that option for the live project on 2026-12-04, and the script's closing block reported `alerts: an email when "Frapp console /healthz" fails`; no alert has fired yet, so the email itself is unproven.

Google's uptime check asks `https://console.frapp.live/healthz` every minute from several regions. When it fails from more than one of them for a minute, the alert policy "Frapp console: not answering" emails the address given to the script. Email is the pager here as everywhere ([`alert-routing.md`](../ops/alert-routing.md)). The check, the channel and the policy are in the console's own project; none of it is the member app's monitoring.

`/healthz` fails when the machine is off, when the console is not running, or when the console can't reach its database. This line, from Cloud Shell, tells them apart:

```bash
gcloud compute ssh console --project=frapp-console --zone=us-east1-b --tunnel-through-iap --quiet --command='systemctl is-active console; curl -s -m 5 localhost:8080/healthz; echo; sudo journalctl -u console -n 30 --no-pager'
```

| What it shows | What it means | What to do |
| ------------- | ------------- | ---------- |
| The SSH itself fails | The machine is stopped or gone | `gcloud compute instances start console --project=frapp-console --zone=us-east1-b`, or [§ Rebuilding the machine](#rebuilding-the-machine) |
| `activating`, and `boot_failed` lines with `ENETUNREACH` and an IPv6 address | `DATABASE_URL` names Supabase's direct host, which is IPv6-only on the free plan | Store the session pooler string in Infisical ([§ Secrets](#secrets)). The console picks it up by itself, because it retries every five seconds |
| `activating`, and `boot_failed` with another reason | A secret is missing or wrong, or a migration was edited | The reason names it |
| `active`, and `"database":"unreachable"` | The process is fine and the database is not answering. A free Supabase project is paused after a week with no activity, which the hourly run ([§ Backups](#backups)) is there to prevent | Open the console's project in the Supabase dashboard and restore it if it is paused |
| `active`, and `"ok":true` | The console is serving on the machine, so the trouble is in front of it | `sudo journalctl -u caddy -n 30 --no-pager` on the machine, and the DNS record for `console.frapp.live` |

## Choices recorded here

- **No web framework and no client bundle.** The server is Node's own `http` module and the pages are HTML the server writes, with one stylesheet and one small script ([`src/http/script.ts`](../../apps/console/src/http/script.ts), corrected 2026-12-04: this line used to say no client JavaScript). Every page works with the script off; it adds what HTML alone cannot do, such as sending a form once, the Find menu and the button that copies the gateway's address. An empty console needs nothing more, the build is one bundled file plus static assets, and there is no build step for the browser to keep in step. The pages carry a plain placeholder style until the console's own look, picked on the concept canvas on 2026-12-02, is built with the pages.
- **Live updates will be the server's own WebSocket stream**, not Supabase Realtime, when the first live panel is built. The allowlist is enforced in one place, the server, and Realtime would add a second door (Supabase's API, with its own row level security to keep right) for the same data.
- **A pinned Node from nodejs.org, not a distribution package.** The machine runs the exact version the script names, checked against its published SHA-256, and CI installs the same one.
- **One machine, a free Supabase project** (owner, 2026-12-04; costs and the options ruled out are on the epic).
- **The backup is made by the server, not by `pg_dump` on the machine.** `pg_dump` has to be at least the database's version, so the machine would carry a second Postgres client to keep in step with Supabase, and a second place that reads the connection string. The server already holds the connection, Postgres converts each row to JSON and back (`row_to_json`, `json_populate_record`), and the restore runs in the test suite on every change. The price is that a copy is built in memory, which suits the little the console stores. Before reading a row the export asks Postgres how much the tables take on disk and refuses past 100 MB, logged as `backup_failed`, at which point the backup needs a streamed copy.

## Running it locally

```bash
npm run build -w frapp-console
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
SUPABASE_PUBLISHABLE_KEY=anything \
CONSOLE_PUBLIC_URL=http://localhost:8080 \
node apps/console/dist/server.mjs
```

That serves the sign-in page against the local Supabase database; a real sign-in needs the console's Supabase project, whose redirect list names only `https://console.frapp.live`. `npm run test -w frapp-console` runs the suite against an in-process Postgres, with Supabase and GitHub stood in for.

## Not built yet

Tracked on the epic: starting work on an issue from the console, and the Hub page. Also not built: assigning an issue, editing its title, description or other labels, and moving it under another epic, which are still done on GitHub. Also still open: verifying the database's certificate ([§ Secrets](#secrets)).
