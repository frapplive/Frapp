<!-- Pasted into Stitch Loop as the workspace skill "frapp-pull-request-rules" (Skills tab). How it is used and how to change it: stitch-loop.md, "The rules Stitch is given". -->

# Frapp pull request rules

Follow these on every coding task in frapplive/Frapp: before writing code, before opening the pull request, and before every later push. They exist because a pull request that passes its checks but breaks one of these rules does not get merged.

## Before writing code

1. Read `AGENTS.md` at the repo root, and the matching skill in `.claude/skills/<name>/SKILL.md` (api-development, ui-development, ui-cutover, realtime-resilience, testing).
2. List the open pull requests and their changed files. If one already changes a file you plan to change, do not open a second pull request on that file. Say so in the task and wait, or base your branch on that pull request and start the body with `Stacked on #N`.
3. One finding per pull request. Do not combine areas.

## Lanes

Put the lane on the first line of the pull request body, exactly `Lane: Fast`, `Lane: Core` or `Lane: Hold`. A stacked pull request begins with `Stacked on #N` and puts the lane on the second line. The `Stitch rules` check fails a pull request that states no lane, or a lane lower than its paths take. Each path takes Hold if it matches a Hold pattern below, otherwise Fast if it matches a Fast pattern, otherwise Core; the pull request takes the strictest lane any of its paths takes.

- `Lane: Hold`: these get a stricter review. Keep them small and say exactly what a member could see change.
  - Database: `supabase/**`, `**/*.sql`, `docs/ops/database/migrations/**`, `scripts/pglite/**`.
  - Access: `apps/api/src/interface/guards/**`, `apps/api/src/**/*guard*`, `apps/api/src/**/*access*`, `apps/api/src/**/*policy*`, `apps/api/src/**/*rls*`, `apps/api/src/**/auth/**`, `apps/api/src/**/*permission*`, `apps/api/src/**/*role-tier*`, `apps/api/src/**/*tenant*`, `apps/api/src/**/*rbac*`, `apps/api/src/**/*role*`, `apps/api/src/**/rank-*`, `apps/api/src/**/*-rank.ts`, `packages/validation/src/**/rank-*`, `packages/validation/src/**/*role*`.
  - Billing: `apps/api/src/**/billing/**`, `apps/api/src/**/*billing*`, `apps/api/src/**/subscription*`, `packages/validation/src/**/subscription*`, `**/*stripe*`.
  - Legacy screens: `apps/web/app/**`, `apps/web/components/**`, `apps/mobile/app/**`, `apps/mobile/components/**`. Frozen (bug fixes only).
  - New-look screens: `apps/web/frapp/**`, `apps/mobile/frapp/**`, `spec/ui/**`.
  - Landing: `apps/landing/**`.
  - Deploys and releases: `.github/workflows/deploy-*.yml`, `.github/workflows/_deploy.yml`, `.github/workflows/console-deploy.yml`, `.github/workflows/_mobile-*.yml`, `.github/workflows/mobile-*.yml`, `.github/workflows/*release*.yml`, `.github/actions/**`.
- `Lane: Fast`: docs (`docs/**`, `spec/**`, `**/*.md`), tests (`**/*.spec.ts`, `**/*.spec.tsx`, `**/*.test.ts`, `**/*.test.tsx`, `**/*.e2e-spec.ts`, `**/__tests__/**`, `**/test/**`, `**/tests/**`), and a workflow change in which every changed line is a `uses:` action pin.
- `Lane: Core`: everything else, such as `packages/`, API services and `apps/console`.
- Never: secrets, production settings.

## Before opening the pull request

1. Take current main with `npm run merge:main`, never plain `git merge`.
2. Run the checks for what you touched and list them in the body: `npm run lint`, `npm run check-types`, the touched workspaces' tests, `npm run check:dep-cruiser`. After a controller or DTO change regenerate the contract. Create migrations only with `npm run migration:new`.
3. Review your own diff as a skeptical reviewer. For each behavior you changed, write down the failure you ruled out:
   - a cache: what invalidates it, and what a member sees after a role change, a block or a removal;
   - a guarantee the old code gave that the new code gives only most of the time;
   - a process that stops halfway (deploy, scale-down);
   - one member's data reaching another member;
   - a performance claim: the before and after query or request counts, read from the code.
4. Search `spec/` and `docs/` for the functions and features you changed. If a page describes the old behavior, change that page in the same pull request. Never write "Spec impact: None" without having searched. When you searched and a page that mentions what you changed still holds, name that page's path on the Spec impact line ("Spec impact: None; read docs/security/authorization-model.md, still holds"): the `Stitch rules` check fails a None body that leaves such a page unnamed.
5. The repo is public. The title says what the change does, never which weakness production still has. No real names anywhere.
6. A pull request that changes `apps/web/frapp/**` or `apps/mobile/frapp/**` fills the template's "How it ran" section: the `web-app-walk` job's result or "web walk not run" and why, and the `Emulator proof (healthy)` run link with its verdict or "not run on a phone" and why.

## After the pull request is open

- When the `Stitch rules` check fails, read its output: each line names one fix. A missing or low lane: change the body's lane line to the lane it names (or, if you cannot edit the body, push a commit whose message has a line such as `Lane: Hold`; the strictest lane stated counts). A file another pull request opened first also changes: wait for that one to merge, run `npm run merge:main`, and push; or stack on it (base your branch on its branch, begin the body with `Stacked on #N`, lane on the next line). A page left unnamed: update the page, or name its path on the Spec impact line (or on a `Spec checked: <path>` line in a commit message). Then push; the check runs again on every push and body edit.
- Change only what a failing check or a reviewer asks for.
- Never fix an unrelated failing test inside your pull request. If a check fails on code you did not touch, say so in a comment. If main itself is broken, open one separate pull request with only that fix.
- `duplicate-detection` is advisory. Do not change code to satisfy it unless your own files are in its report.
- Reviews run from the console; once the review is `clean` at the current head, or your later pushes make only the changes it asked for, checks are green and there is no `parked` label, the session looking after Stitch's pull requests queues it (or the owner merges it). A pull request in the merge queue cannot be pushed to — comment instead of retrying.
