# Reviewing Stitch pull requests

Google's Stitch Loop opens pull requests on this repository as `google-labs-stitch[bot]`, on `stitch/…` branches. Stitch opens one only when Paul presses Start on a suggestion. Those pull requests run CI, but they skip everything the team does before opening a pull request: they have no issue and no `Asked by:` line, no `/diff-review` has run on them, and nobody checked them against open pull requests on the same screen. On 2026-12-11 five opened in 20 minutes (#7744 to #7748), and one of them (#7745) passed its checks while carrying a regression.

Paul decided on 2026-12-11 that Stitch pull requests are reviewed **by lane, from the paths they touch**, and that the reviews run from the console's Work page ([#7758](https://github.com/frapplive/Frapp/issues/7758)). The review session itself never approves, queues, merges or pushes ([§ How it runs](#how-it-runs-the-stitch-section-of-work)); a pull request the review cleared is queued by the session named in [`AGENTS.md` § Pull requests from Stitch Loop](../../AGENTS.md#pull-requests-from-stitch-loop), or merged by Paul from the Work page's Merge button. For Stitch Loop's platform behavior, workspace skill syncing, and the `Stitch rules` check, see [`stitch-loop.md`](stitch-loop.md).

## The lanes

The highest lane a pull request touches wins. Each path takes Hold if it matches a Hold rule, otherwise Fast if it matches a Fast rule, otherwise Core. A path no rule names is Core, so an unknown path never lands in Fast.

| Lane | Paths | Before merge |
| --- | --- | --- |
| Fast | Docs and tests only, or a workflow change in which every changed line is a `uses:` action pin | One review pass and green CI |
| Core | Packages, the API, the console, and any path no rule names | A full `/diff-review` by a session that loads the matching skill (`realtime-resilience` for chat), an issue filed for the work, and a staging check when realtime or stored data is involved |
| Hold | Access checks, guards, database rules and migrations, billing, legacy screens (frozen), new-look screens (the cutover owns them), the landing site (its cutover replaces it), and deploy workflows | Never merged from Stitch. The suggestion becomes an issue for the team's own agents |

The owner's current rule for Hold is the one in [`stitch-loop.md` § Lanes](stitch-loop.md#lanes), and [#7789](https://github.com/frapplive/Frapp/issues/7789) tracks updating this table and the console to match.

The globs, copied from [`apps/console/src/stitch-lanes.ts`](../../apps/console/src/stitch-lanes.ts), which owns them. If this table and that file disagree, the file is right; fix this copy.

- **Hold.** Database: `supabase/**`, `**/*.sql`, `docs/ops/database/migrations/**`, `scripts/pglite/**`. Access: `apps/api/src/interface/guards/**`, `apps/api/src/**/*guard*`, `apps/api/src/**/*access*`, `apps/api/src/**/*policy*`, `apps/api/src/**/*rls*`, `apps/api/src/**/auth/**`, `apps/api/src/**/*permission*`, `apps/api/src/**/*role-tier*`, `apps/api/src/**/*tenant*`, `apps/api/src/**/*rbac*`, `apps/api/src/**/*role*`, `apps/api/src/**/rank-*`, `apps/api/src/**/*-rank.ts`, `packages/validation/src/**/rank-*`, `packages/validation/src/**/*role*`. Billing: `apps/api/src/**/billing/**`, `apps/api/src/**/*billing*`, `apps/api/src/**/subscription*`, `packages/validation/src/**/subscription*`, `**/*stripe*`. Legacy screens: `apps/web/app/**`, `apps/web/components/**`, `apps/mobile/app/**`, `apps/mobile/components/**`. New-look screens: `apps/web/frapp/**`, `apps/mobile/frapp/**`, `spec/ui/**`. Landing: `apps/landing/**`. Deploys and releases: `.github/workflows/deploy-*.yml`, `.github/workflows/_deploy.yml`, `.github/workflows/console-deploy.yml`, `.github/workflows/_mobile-*.yml`, `.github/workflows/mobile-*.yml`, `.github/workflows/*release*.yml`, `.github/actions/**`.
- **Fast.** Docs: `docs/**`, `spec/**`, `**/*.md`. Tests: `**/*.spec.ts`, `**/*.spec.tsx`, `**/*.test.ts`, `**/*.test.tsx`, `**/*.e2e-spec.ts`, `**/__tests__/**`, `**/test/**`, `**/tests/**`. A `.github/workflows/*.yml` file whose patch only moves `uses:` pins is Fast too: every changed line is a `uses:` line, and the actions removed are the actions added, so a new step or a swapped action is not a pin move.
- **Core.** Everything else.

A pure function that ships a before/after proof cannot be recognised from its paths, so it lands in Core. Its reviewer may say in the review comment that one pass would have been enough, but never lowers the lane. If GitHub lists more files than the console reads (3,000), the pull request is never lower than Core. A renamed file counts at its old path as well as its new one, so moving a held file out of its folder is still held.

A Stitch change that alters who may do what (a guard, a role check, a cache on either) is not merged from Stitch whatever its lane: pass its finding to the issue that owns the area so a session can build it there.

## How it runs: the Stitch section of Work

The console reads each Stitch pull request's files whenever its head commit moves, and shows every open one in the **Stitch** section of the Work page, with its lane as a chip. Hovering the chip shows what the lane needs and which paths decided it.

- **Fast and Core** rows have the track Lane · Review · Stitch · Checks · Merged and a **Review** button. One press starts a review session on the account's standard task (never its deep one), in an account whose GitHub login may write to the repository, because Stitch answers only comments from people with write access. The console reads whether each account's login may write when Review is pressed, at most once a day per login; a review that finds no such account waits in line with that reason. The session is bound to the one session that took its start, as an investigation is, and only that session's verdict is kept. It:
  1. diffs the pull request's head against `main` and loads the skills its paths call for;
  2. runs `/diff-review`: one pass for Fast, the full run for Core. It reads only: it never runs, installs, builds or tests the pull request's code, since its author is outside the team and the session holds the team's credentials;
  3. names any open pull request that touches the same screen ([`AGENTS.md` § Autonomous PR lifecycle](../../AGENTS.md#autonomous-pr-lifecycle-cloud-sessions));
  4. for Core, files the issue for the work in triage and adds `Fixes #<issue>` to the pull request's body (if Stitch rewrites the body, the console still closes that issue when the pull request merges);
  5. posts its findings as one comment on the pull request, ending `<!-- frapp-stitch-review sha=… verdict=clean|changes -->`;
  6. checks in done with its verdict, and for Core the issue it filed. The console keeps that issue only when it was opened after the review started.

  The row then shows **clean**, or **changes asked** with the Stitch stop waiting on Stitch. When Stitch pushes a new head, the button comes back as **Review again**. A clean, green pull request shows the owner a Merge button, which opens it on GitHub.
- **Hold** rows have the track Lane · Issue · Closed and a **Turn into issue** button. One press files an issue in triage from the pull request's description (fenced as text, so a line in it such as "Blocked by #12" is never read as the issue's own), and comments a pointer to it on the pull request. Closing the pull request stays a person's job on GitHub.

The review session never approves, queues, merges, pushes to a `stitch/` branch or closes the pull request. A review start joins the start queue at the front, never waits behind the build queue, and runs past the At a time limit, as a fix does. It still counts as running, and it starts only in an account with room to finish it. Pacing learns a review's use of the 5-hour window separately from other starts. Until five reviews have finished, it assumes 10% over 35 minutes.

## Who asked

An issue filed by Turn into issue records who pressed it on its `Asked by:` line, as every issue filed from the console does. A `Source:` line names the Stitch pull request it came from. The console never files in another person's name, so the plan's wording (`Asked by: Paul (Stitch suggestion, …)`) became the presser's line plus the `Source:` line. A Core review's issue is filed by the review session through the console, so its `Asked by:` line names the person that session's connection acts for.

## Security fixes

This repository is public. The title of a pull request or an issue must not describe a weakness that production still has. #7746 is the example: its title named the zip-bomb hole it closed. An issue filed by Turn into issue never reuses the pull request's own title, and is named `Stitch suggestion from #N: <what it touches>`. A Core reviewer names the work's issue the same careful way.
