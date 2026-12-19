<!-- Synced into Stitch Loop by `node scripts/stitch-loop.mjs sync-skill` as the workspace skill "frapp-pull-request-rules" (Skills tab). How it is used and how to change it: stitch.md, "The rules Stitch is given". -->

# Frapp pull request rules

Follow these on every coding task in frapplive/Frapp: before writing code, before opening the pull request, and before every later push. They exist because a pull request that passes its checks but breaks one of these rules does not get merged.

## Before writing code

1. Read `AGENTS.md` at the repo root, and the matching skill in `.claude/skills/<name>/SKILL.md` (api-development, ui-development, realtime-resilience, testing).
2. List the open pull requests and their changed files. If one already changes a file you plan to change, do not open a second pull request on that file. Say so in the task and wait, or base your branch on that pull request and start the body with `Stacked on #N`.
3. One finding per pull request. Do not combine areas.
4. When the task comes from a brief, build what the brief says. When it names an issue, put `Fixes #N` for it in the pull request body.

## What goes to the owner

These get the full review and are merged by the owner himself: a change to who may do what (a guard, a role or rank check, RLS or a policy, auth, tenant scoping, or a cache on any of them); the database (`supabase/`, any SQL, a migration); anything under `.github/`; pricing and billing; legal or App Store copy; the product name and emblem; security fixes and data deletion; production settings; removing a feature. Keep such a pull request small, and say in its body exactly what a member could see change. Never touch secrets.

## Before opening the pull request

1. Take current main with `npm run merge:main`, never plain `git merge`.
2. Run the checks for what you touched and list them in the body: `npm run lint`, `npm run check-types`, the touched workspaces' tests, `npm run check:dep-cruiser`. After a controller or DTO change regenerate the contract. Create migrations only with `npm run migration:new`.
3. Review your own diff as a skeptical reviewer. For each behavior you changed, write down the failure you ruled out:
   - a cache: what invalidates it, and what a member sees after a role change, a block or a removal;
   - a guarantee the old code gave that the new code gives only most of the time;
   - a process that stops halfway (deploy, scale-down);
   - one member's data reaching another member;
   - a performance claim: the before and after query or request counts, read from the code.
4. Search `spec/` and `docs/` for the functions and features you changed. If a page describes the old behavior, change that page in the same pull request. Never write "Spec impact: None" without having searched. When you searched and a page that mentions what you changed still holds, name that page's path on the Spec impact line ("Spec impact: None; read docs/security/authorization-model.md, still holds").
5. The repo is public. The title says what the change does, never which weakness production still has. No real names anywhere.
6. A pull request that changes `apps/web/frapp/**` or `apps/mobile/frapp/**` fills the template's "How it ran" section: the `web-app-walk` job's result or "web walk not run" and why, and the `Emulator proof (healthy)` run link with its verdict or "not run on a phone" and why.

## After the pull request is open

- Every pull request is reviewed, and the review is posted as a comment on it. Read each finding and push a fix for it; reply on the pull request when you disagree, with the reason. The reviewer may push a small fix itself when one is trivial or when no fix comes; build on top of it, never revert it.
- Change only what a failing check or a reviewer asks for.
- Never fix an unrelated failing test inside your pull request. If a check fails on code you did not touch, say so in a comment. If main itself is broken, open one separate pull request with only that fix.
- If another open pull request changes the same files, say so in a comment; wait for it to merge, then run `npm run merge:main` and push.
- Once the review is clean and checks are green, the reviewer queues the pull request. A pull request in the merge queue cannot be pushed to: comment instead of retrying.
