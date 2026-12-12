<!-- Pasted into Stitch Loop as the workspace skill "frapp-pull-request-rules" (Skills tab). How it is used and how to change it: stitch-loop.md, "The rules Stitch is given". -->

# Frapp pull request rules

Follow these on every coding task in frapplive/Frapp: before writing code, before opening the pull request, and before every later push. They exist because a pull request that passes its checks but breaks one of these rules does not get merged.

## Before writing code

1. Read `AGENTS.md` at the repo root, and the matching skill in `.claude/skills/<name>/SKILL.md` (api-development, ui-development, ui-cutover, realtime-resilience, testing).
2. List the open pull requests and their changed files. If one already changes a file you plan to change, do not open a second pull request on that file. Say so in the task and wait, or base your branch on that pull request and start the body with `Stacked on #N`.
3. One finding per pull request. Do not combine areas.

## Lanes

Put the lane on the first line of the pull request body.

- `Lane: Fast`: docs, tests only, workflow pins, pure functions with a before and after proof.
- `Lane: Core`: `packages/chat-core`, API services, shared packages and hooks, `apps/console`, `apps/landing`.
- `Lane: Hold`: guards and access checks (`apps/api/src/interface/guards`, channel access, roles and permissions), `supabase/migrations`, database policies, billing, deploy workflows, new-look screens (`apps/web/frapp`, `apps/mobile/frapp`). These get a stricter review. Keep them small and say exactly what a member could see change.
- Never: legacy screens (anything under `apps/web` or `apps/mobile` outside the `frapp` folders) except a bug fix, secrets, production settings.

## Before opening the pull request

1. Take current main with `npm run merge:main`, never plain `git merge`.
2. Run the checks for what you touched and list them in the body: `npm run lint`, `npm run check-types`, the touched workspaces' tests, `npm run check:dep-cruiser`. After a controller or DTO change regenerate the contract. Create migrations only with `npm run migration:new`.
3. Review your own diff as a skeptical reviewer. For each behavior you changed, write down the failure you ruled out:
   - a cache: what invalidates it, and what a member sees after a role change, a block or a removal;
   - a guarantee the old code gave that the new code gives only most of the time;
   - a process that stops halfway (deploy, scale-down);
   - one member's data reaching another member;
   - a performance claim: the before and after query or request counts, read from the code.
4. Search `spec/` and `docs/` for the functions and features you changed. If a page describes the old behavior, change that page in the same pull request. Never write "Spec impact: None" without having searched.
5. The repo is public. The title says what the change does, never which weakness production still has. No real names anywhere.

## After the pull request is open

- Change only what a failing check or a reviewer asks for.
- Never fix an unrelated failing test inside your pull request. If a check fails on code you did not touch, say so in a comment. If main itself is broken, open one separate pull request with only that fix.
- `duplicate-detection` is advisory. Do not change code to satisfy it unless your own files are in its report.
- A pull request in the merge queue cannot be pushed to. Comment instead of retrying.
