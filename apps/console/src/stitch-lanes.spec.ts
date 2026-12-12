import { describe, expect, it } from "vitest";

import { globRegex, laneOf, pathLane, pinOnly, skillsFor } from "./stitch-lanes.js";

/** The paths of the Stitch pull requests open on 2026-12-11 and 12, read from GitHub, with the lane each is reviewed in. */
const REAL: readonly { pull: number; lane: "fast" | "core" | "hold"; paths: string[] }[] = [
  { pull: 7744, lane: "core", paths: ["packages/chat-core/src/cache-order.spec.ts", "packages/chat-core/src/cache.spec.ts", "packages/chat-core/src/cache.ts"] },
  {
    pull: 7745,
    lane: "core",
    paths: [
      "apps/mobile/lib/chat/use-chat-channel.spec.tsx",
      "apps/mobile/lib/chat/use-chat-channel.ts",
      "apps/web/lib/chat/use-chat-channel.spec.tsx",
      "apps/web/lib/chat/use-chat-channel.ts",
      "packages/chat-core/src/cache.ts",
      "packages/chat-core/src/realtime-manager.spec.ts",
      "packages/chat-core/src/realtime-manager.ts",
      "packages/chat-core/src/realtime-subscribed-window.spec.ts",
    ],
  },
  {
    pull: 7746,
    lane: "core",
    paths: [
      "apps/api/src/infrastructure/extraction/document-text-extractor.spec.ts",
      "apps/api/src/infrastructure/extraction/document-text-extractor.ts",
      "apps/api/src/infrastructure/extraction/office-xml-text.ts",
      "apps/console/src/claude-cli.spec.ts",
      "spec/architecture/README.md",
    ],
  },
  {
    pull: 7747,
    lane: "hold",
    paths: [
      "apps/api/src/application/services/channel-access.service.ts",
      "apps/api/src/application/services/chat.service.ts",
      "apps/api/src/interface/guards/request-reads-sharing.spec.ts",
      "apps/api/src/modules/channel-access/channel-access.module.ts",
      "apps/api/test/chat-hot-path.e2e-spec.ts",
    ],
  },
  { pull: 7748, lane: "hold", paths: ["apps/landing/app/pages.spec.ts", "apps/landing/app/site.css", "apps/landing/components/compare/compare-page.tsx"] },
  {
    pull: 7752,
    lane: "core",
    paths: ["apps/console/src/http/pages.ts", "apps/console/src/http/script.spec.ts", "apps/console/web/shell/shell.tsx", "apps/console/web/styles/kit.css", "docs/guides/developer-console.md"],
  },
  {
    pull: 7753,
    lane: "hold",
    paths: ["apps/api/src/application/services/school.service.ts", "apps/api/src/interface/guards/custom-throttler.guard.ts", "spec/behavior/ifc-recruitment.md"],
  },
  {
    pull: 7754,
    lane: "hold",
    paths: ["apps/api/openapi.json", "apps/web/app/(frapp)/x/layout.tsx", "apps/web/frapp/chat/chat-pages.tsx", "packages/hooks/src/use-chat.ts", "spec/ui/cutover.md"],
  },
  { pull: 7755, lane: "core", paths: ["apps/api/src/application/services/chat-attachment.service.ts", "apps/api/src/application/services/signed-objects.ts"] },
  { pull: 7756, lane: "core", paths: ["apps/console/web/kit/dialog.tsx", "apps/console/web/kit/menu.tsx", "apps/console/web/pages/accounts.tsx", "apps/console/web/styles/dialog.css"] },
  {
    pull: 7757,
    lane: "hold",
    paths: ["docs/ops/database/migrations/20261211213948_hot_path_list_composite_indexes.md", "scripts/pglite/landmarks.mjs", "supabase/migrations/20261211213948_hot_path_list_composite_indexes.sql"],
  },
  {
    pull: 7761,
    lane: "core",
    paths: ["apps/api/src/application/services/activity-card.service.ts", "apps/api/src/infrastructure/supabase/request-reads.ts", "docs/security/authorization-model.md"],
  },
];

describe("globRegex", () => {
  it("reads ** as any number of folders, none included, and * as one name", () => {
    expect(globRegex("**/*.md").test("README.md")).toBe(true);
    expect(globRegex("**/*.md").test("docs/a/b.md")).toBe(true);
    expect(globRegex("docs/**").test("docs/a/b.md")).toBe(true);
    expect(globRegex("apps/web/app/**").test("apps/web/app/(frapp)/x/layout.tsx")).toBe(true);
    expect(globRegex("apps/api/src/**/*guard*").test("apps/api/src/interface/guards/custom-throttler.guard.ts")).toBe(true);
    expect(globRegex(".github/workflows/deploy-*.yml").test(".github/workflows/deploy-staging.yml")).toBe(true);
    expect(globRegex(".github/workflows/deploy-*.yml").test(".github/workflows/sub/deploy-staging.yml")).toBe(false);
    expect(globRegex("docs/**").test("docsx/a.md")).toBe(false);
  });
});

describe("pathLane", () => {
  it("holds access checks, guards, the database, billing, the screens, landing and deploys", () => {
    for (const path of [
      "supabase/migrations/1_x.sql",
      "apps/api/src/interface/guards/chapter.guard.ts",
      "apps/api/src/application/services/channel-access.service.ts",
      "apps/api/src/modules/billing/billing.module.ts",
      "apps/api/src/infrastructure/billing/stripe.service.ts",
      "apps/web/components/chat/list.tsx",
      "apps/mobile/app/(tabs)/index.tsx",
      "apps/web/frapp/chat/chat-pages.tsx",
      "apps/mobile/frapp/home.tsx",
      "apps/landing/app/page.tsx",
      ".github/workflows/deploy-production.yml",
      ".github/workflows/_deploy.yml",
    ])
      expect(pathLane(path).lane, path).toBe("hold");
  });

  it("holds a test beside a held path: the hold globs come first", () => {
    expect(pathLane("apps/api/src/interface/guards/request-reads-sharing.spec.ts").lane).toBe("hold");
    expect(pathLane("apps/landing/app/pages.spec.ts").lane).toBe("hold");
  });

  it("holds the API's permission matrix and tenant rules", () => {
    expect(pathLane("apps/api/src/domain/constants/permissions.ts")).toEqual({ lane: "hold", group: "access" });
    expect(pathLane("apps/api/src/application/services/role-tier.service.ts").lane).toBe("hold");
    expect(pathLane("apps/api/src/application/services/tenant.service.ts").lane).toBe("hold");
  });

  it("takes docs and tests as Fast, even inside a package", () => {
    expect(pathLane("docs/ci-cd/x.md")).toEqual({ lane: "fast", group: "docs" });
    expect(pathLane("packages/chat-core/src/cache.spec.ts")).toEqual({ lane: "fast", group: "tests" });
    expect(pathLane("apps/api/test/chat-hot-path.e2e-spec.ts").lane).toBe("fast");
  });

  it("puts packages, the API, the console and any unnamed path in Core", () => {
    expect(pathLane("packages/chat-core/src/cache.ts")).toEqual({ lane: "core", group: "packages" });
    expect(pathLane("apps/api/src/application/services/chat.service.ts")).toEqual({ lane: "core", group: "API" });
    expect(pathLane("apps/console/src/queue.ts")).toEqual({ lane: "core", group: "console" });
    expect(pathLane("package-lock.json")).toEqual({ lane: "core", group: "unnamed" });
    expect(pathLane(".github/workflows/ci.yml")).toEqual({ lane: "core", group: "unnamed" });
  });

  it("takes a workflow as Fast only when its patch only moves pins", () => {
    expect(pathLane(".github/workflows/ci.yml", true)).toEqual({ lane: "fast", group: "action pins" });
    // A deploy workflow stays held whatever its patch.
    expect(pathLane(".github/workflows/deploy-staging.yml", true).lane).toBe("hold");
  });
});

describe("pinOnly", () => {
  it("is true when every changed line is a uses: pin", () => {
    const patch = [
      "@@ -10,7 +10,7 @@ jobs:",
      "     steps:",
      "-      - uses: actions/checkout@08eba0b27e820071cde6df949e0beb9ba4906955 # v4.3.0",
      "+      - uses: actions/checkout@ff7abcd0c3c05ccf6adc123a8cd1fd4fb30fb493 # v5.0.0",
      "       - name: Install",
      "-        uses: actions/setup-node@v4",
      "+        uses: actions/setup-node@v5",
    ].join("\n");
    expect(pinOnly(patch)).toBe(true);
  });

  it("is false when an action is swapped for another, added or dropped: only refs may move", () => {
    expect(pinOnly("@@ -1 +1 @@\n-      - uses: actions/checkout@v4\n+      - uses: someone-else/checkout@main")).toBe(false);
    expect(pinOnly("@@ -1 +1,2 @@\n+      - uses: thirdparty/action@v1")).toBe(false);
    expect(pinOnly("@@ -1,2 +1 @@\n-      - uses: actions/cache@v4")).toBe(false);
  });

  it("is false for any other change, an empty patch, or none", () => {
    expect(pinOnly("@@ -1 +1 @@\n-      run: npm test\n+      run: npm test -- --ci")).toBe(false);
    expect(pinOnly("@@ -1 +1 @@\n+      - uses: actions/checkout@v5\n+        with:\n+          fetch-depth: 0")).toBe(false);
    expect(pinOnly("")).toBe(false);
    expect(pinOnly(null)).toBe(false);
  });
});

describe("laneOf", () => {
  it("takes the highest lane any path takes, and names the paths that decided it", () => {
    const of = laneOf(["docs/a.md", "packages/chat-core/src/cache.ts", "apps/web/components/x.tsx"]);
    expect(of.lane).toBe("hold");
    expect(of.deciding).toEqual(["apps/web/components/x.tsx"]);
    expect(of.groups).toEqual(["legacy screens"]);
  });

  it("is Fast for docs and tests only", () => {
    expect(laneOf(["docs/a.md", "packages/chat-core/src/cache.spec.ts"]).lane).toBe("fast");
  });

  it("is Core when GitHub has named no path: an unknown never lands in Fast", () => {
    expect(laneOf([]).lane).toBe("core");
  });

  it("reads a pin-only workflow as Fast from the set it is handed", () => {
    expect(laneOf([".github/workflows/ci.yml"]).lane).toBe("core");
    expect(laneOf([".github/workflows/ci.yml"], new Set([".github/workflows/ci.yml"])).lane).toBe("fast");
  });

  it.each(REAL)("puts #$pull in $lane, from its real paths", ({ paths, lane }) => {
    expect(laneOf(paths).lane).toBe(lane);
  });
});

describe("skillsFor", () => {
  it("loads realtime-resilience for chat and api-development for the API", () => {
    expect(skillsFor(["packages/chat-core/src/cache.ts"])).toEqual(["realtime-resilience"]);
    expect(skillsFor(["apps/api/src/application/services/chat.service.ts"])).toEqual(["realtime-resilience", "api-development"]);
    expect(skillsFor(["apps/console/src/queue.ts"])).toEqual(["console"]);
    expect(skillsFor(["docs/a.md"])).toEqual([]);
  });
});
