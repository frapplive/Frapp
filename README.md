# Frapp

Frapp is a chat app for Greek-letter organizations. Events, tasks, points, polls and the rest live inside the conversation instead of behind their own tabs. Chat is free, unlimited and always on.

Tiers, audience, vocabulary, and the rest of the positioning live in
[`spec/product/positioning.md`](spec/product/positioning.md).

## Modules are chat integrations

A module ships as a slash command in the composer, a rich message in the chat, and a dashboard view only when a calendar, a board or a leaderboard adds something. The pattern and the rules every message card follows: [`spec/behavior/integrations.md`](spec/behavior/integrations.md). Which modules exist: `MODULE_CATALOG` in [`packages/org-archetypes`](packages/org-archetypes).

## AI

Frapp Intelligence answers from the chapter's own sources and cites every answer. It reads documents, posted minutes, and channel messages from members who said yes. The roster, events, points and attendance are read live, with the asker's own permissions. Direct messages are never read. What it may and may not do: [`spec/behavior/ai.md`](spec/behavior/ai.md).

## Repository Structure

```
apps/
  api/        NestJS REST API
  web/        Next.js web app (app.frapp.live)
  mobile/     Expo app (iOS and Android)
  desktop/    Electron desktop app
  landing/    Next.js marketing site (frapp.live)
  console/    The team's own developer console
packages/     Shared workspaces (`@repo/*`)
help/         The public help pages (frapp.live/help)
spec/         Product, behavior, architecture and environments
supabase/     Supabase config, migrations and Edge Functions
docs/         Developer guides and runbooks
```

What each package is for: [`spec/architecture/README.md` § 4](spec/architecture/README.md#4-shared-packages). The stack: [§ 1](spec/architecture/README.md#1-high-level-stack).

## A note on the two names

The product is **Frapp** ([ADR-25](spec/architecture/adr/adr-25.md), 2026-09-23). **Signet** is
the design system's internal name, so you'll see it in tokens (`--signet-*`), file names and
design-system specs. It never appears in user-visible text: ADR-25's code steps have all landed,
and `scripts/ci/__tests__/frapp-naming.test.mjs` fails a Signet string in any surface's copy.
Code identifiers, the root npm package name, the Expo `slug`, the iOS bundle id
(`live.frapp.mobile`) and the domains are `frapp` permanently. The binding rule is
[`spec/ui/brand-identity.md` § 1](spec/ui/brand-identity.md#1-identity).

## Spec-Driven Development

All product decisions, behavior rules, and architecture are documented in the `spec/` directory:

- **[spec/product/](spec/product/README.md)** — Features, user flows, surfaces, onboarding.
- **[spec/behavior/](spec/behavior/README.md)** — Rules, edge cases, invariants, error handling.
- **[spec/architecture/README.md](spec/architecture/README.md)** — Stack, data model, auth, storage, API contracts.
- **[spec/environments/README.md](spec/environments/README.md)** — Environment model (local, staging, production); CI/CD.

How `spec/` relates to code, and what to do when they disagree: [`AGENTS.md` § Spec vs code](AGENTS.md#spec-vs-code).

**Documentation map (guides + runbooks + how they relate to spec):** [docs/README.md](docs/README.md).

## Quick Start

- **Set up a machine and run the stack:** [docs/guides/getting-started.md](docs/guides/getting-started.md), the one step-by-step setup, from clone to a healthy API.
- **Per-app commands, no-Infisical fallback, mobile, and URLs:** [docs/internal/environment/LOCAL_DEV.md](docs/internal/environment/LOCAL_DEV.md).
- **Working on a change:** [CONTRIBUTING.md](CONTRIBUTING.md).
- **Environment model:** [spec/environments/README.md](spec/environments/README.md). Every variable, per app and environment: [ENV_REFERENCE.md](docs/internal/environment/ENV_REFERENCE.md).
