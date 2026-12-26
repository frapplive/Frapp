import * as fs from "node:fs";
import * as path from "node:path";
import ts from "typescript";
import { beforeAll, describe, expect, it } from "vitest";

/**
 * Being an alum limits nothing (#8816). What a member is left out of comes
 * from their roles' four switches, read through `RbacService.inclusions` and
 * `isIncluded`, or `leftOutOf` in `@repo/validation`. The first new rule that
 * asks "are they an alum?" would limit someone whose chapter switched them in,
 * and nothing on the role page would say so. So each place that still reads
 * the Alumni role is named here, with why it isn't a limit, and any other
 * fails.
 *
 * It reads the API, both apps and every package, so it sits here: CI runs this
 * package's tests on every code change, and each app's only on its own.
 */
const REPO = path.resolve(__dirname, "../../..");

const ROOTS = [
  "apps/api/src",
  // The new tree still imports from the older folders beside it.
  ...["web", "mobile"].flatMap((app) =>
    ["frapp", "app", "lib", "components"].map((dir) => `apps/${app}/${dir}`),
  ),
  ...fs
    .readdirSync(path.join(REPO, "packages"))
    .map((name) => `packages/${name}/src`)
    .filter((dir) => fs.existsSync(path.join(REPO, dir))),
];

const LISTS = "lists or labels alumni; what they may do is not asked here";

/** File, then the function, method or constant that reads it, then why. */
const ALLOWED: Record<string, Record<string, string>> = {
  // The Directory: the Alumni list, its order, and a member's own card.
  "apps/api/src/application/services/member.service.ts": {
    MemberProfile: LISTS,
    findByChapter: LISTS,
    buildProfile: LISTS,
    searchByChapterAndName: LISTS,
    findAlumniByChapter: LISTS,
    mergeMemberWithUser: LISTS,
  },
  "apps/api/src/interface/dtos/member-profile.dto.ts": {
    is_alumni: LISTS,
  },
  "packages/hooks/src/use-directory.ts": {
    isMissingBaseRole: "base-role choice: Alumni is one of the three",
    useDirectory: LISTS,
  },
  "packages/hooks/src/directory-page.ts": { memberFacts: LISTS },
  "packages/hooks/src/directory-views.ts": { directoryRowFacts: LISTS },
  "packages/hooks/src/directory-scale-fixtures.ts": {
    scaleRoles: "sample members for the Directory tests",
    scaleMembers: "sample members for the Directory tests",
    scaleRows: "sample members for the Directory tests",
  },
  "packages/hooks/src/chapter-tiles.ts": {
    Member: LISTS,
    directoryTile: LISTS,
  },
  "packages/hooks/src/fraternal-order.ts": {
    FraternalRankMember: "the order alumni sort in",
    fraternalRank: "the order alumni sort in",
    fraternalDrop: "the order alumni sort in",
  },
  "packages/hooks/src/member-page.ts": {
    useMemberBody: "base-role choice: Alumni is one of the three",
  },
  "packages/hooks/src/name-card.ts": {
    nameCardLine: "the line under someone's name",
    memberCardStatus: "an alumnus who is away is not marked offline",
  },
  "apps/web/frapp/directory/member-card.tsx": { MemberBody: LISTS },
  "apps/web/frapp/profile/own-name-card.tsx": { OwnNameCard: LISTS },
  "apps/web/frapp/profile/profile-pane.tsx": { ProfilePane: LISTS },
  "apps/mobile/frapp/directory/member-screen.tsx": { Member: LISTS },
  "apps/mobile/frapp/profile/profile-screen.tsx": { ProfileScreen: LISTS },
  // Active and alumni counts.
  "apps/api/src/application/services/house.service.ts": {
    read: "the active and alumni counts",
  },
  // The roles themselves: which are seeded, and which is a base role.
  "apps/api/src/domain/constants/permissions.ts": {
    SystemRoleKeys: "defines the key",
    ALUMNI_ROLE_NAME: "the name the seeded role starts with",
    SEEDED_ROLES: "the seed: what a new chapter starts with",
  },
  "apps/api/src/application/services/chapter.service.ts": {
    seedTenant: "the seed: a new chapter's Alumni channels",
  },
  "packages/validation/src/everyone-role.ts": {
    BASE_ROLE_SYSTEM_KEYS: "base-role choice: Alumni is one of the three",
  },
  "apps/api/src/application/services/rbac.service.ts": {
    getAlumniRoleId: "the one lookup the Directory and counts use",
    update: "keeps the role from ranking above Everyone in the tiers",
    resolveEligibleClaimants:
      "who may claim an ownerless chapter, which is rank, not an area",
  },
  // Frapp Intelligence's roster and service hours tools, and who is asking.
  "apps/api/src/application/services/ask/agent/tools-chapter/find-member.tool.ts":
    { run: LISTS },
  "apps/api/src/application/services/ask/agent/tools-chapter/people.ts": {
    ProfileForAsk: LISTS,
  },
  "apps/api/src/application/services/ask/agent/tools-chapter/roster.tool.ts": {
    run: LISTS,
  },
  "apps/api/src/application/services/ask/agent/tools-chapter/service-hours.tool.ts":
    { run: "who the answer lists; service hours have no switch" },
  "apps/api/src/application/services/ask/ask.service.ts": {
    ALUMNI_SYSTEM_KEY: "tells the model who is asking",
    asker: "tells the model who is asking",
  },
  "packages/api-sdk/src/types.ts": { components: "generated from the API's" },
};

/**
 * What reading the role looks like: its key, a name that holds the role, its
 * id or the test for it (`alumniRole`, `getAlumniRoleId`, `alumni_role_id`,
 * `hasAlumniRole`), and the old `isAlumni`.
 */
const readsRole = (text: string) =>
  /^ALUMNI(_\w*KEY)?$/.test(text) ||
  /alumni_?role/i.test(text) ||
  /^is_?alum(ni|nus)?$/i.test(text);

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return ["node_modules", "dist", ".next"].includes(entry.name)
        ? []
        : sourceFiles(full);
    }
    return /\.[jt]sx?$/.test(entry.name) &&
      !/\.(spec|test)\.[jt]sx?$/.test(entry.name)
      ? [full]
      : [];
  });
}

/**
 * The outermost function, constant or type each read sits in, or the method
 * within a class; `(top)` for an import. Parsed, so a comment never counts.
 */
function readersIn(fileName: string, source: string): Set<string> {
  const readers = new Set<string>();
  if (!/alum/i.test(source)) return readers;
  const visit = (node: ts.Node, owner: string): void => {
    let inside = owner;
    if (
      (owner === "" && ts.isVariableDeclaration(node)) ||
      (owner === "" &&
        (ts.isFunctionDeclaration(node) ||
          ts.isInterfaceDeclaration(node) ||
          ts.isTypeAliasDeclaration(node) ||
          ts.isEnumDeclaration(node))) ||
      (ts.isClassElement(node) && ts.isClassLike(node.parent))
    ) {
      inside = node.name?.getText() ?? owner;
    } else if (owner === "" && ts.isClassDeclaration(node)) {
      inside = node.name?.text ?? owner;
    }
    if (
      (ts.isIdentifier(node) || ts.isStringLiteralLike(node)) &&
      readsRole(node.text)
    ) {
      readers.add(inside || "(top)");
    }
    ts.forEachChild(node, (child) => visit(child, inside));
  };
  visit(
    ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true),
    "",
  );
  return readers;
}

describe("the Alumni role limits nothing (#8816)", () => {
  const found = new Map<string, Set<string>>();

  beforeAll(() => {
    for (const root of ROOTS) {
      for (const full of sourceFiles(path.join(REPO, root))) {
        const readers = readersIn(full, fs.readFileSync(full, "utf8"));
        if (readers.size > 0) {
          found.set(
            path.relative(REPO, full).split(path.sep).join("/"),
            readers,
          );
        }
      }
    }
  });

  it("is read only where it is not a limit", () => {
    const unexplained = [...found].flatMap(([file, readers]) =>
      [...readers]
        .filter((reader) => !ALLOWED[file]?.[reader])
        .map((reader) => `${file}: ${reader}`),
    );
    if (unexplained.length === 0) return;
    throw new Error(
      [
        "These read the Alumni role, which decides nothing about what a member may do:",
        ...unexplained.map((reader) => `  ${reader}`),
        "",
        "To leave someone out of events, tasks, study hours or points, ask their roles' switches:",
        "  in the API, RbacService.inclusions(chapterId) or isIncluded(chapterId, userId, area);",
        "  in an app or a package, leftOutOf from @repo/validation.",
        "If it only lists, sorts or names alumni, add it to ALLOWED in packages/validation/src/alumni-limits.spec.ts with why.",
      ].join("\n"),
    );
  });

  it("names no reader that is gone", () => {
    const gone = Object.entries(ALLOWED).flatMap(([file, readers]) =>
      Object.keys(readers)
        .filter((reader) => !found.get(file)?.has(reader))
        .map((reader) => `${file}: ${reader}`),
    );
    // Remove these lines from ALLOWED.
    expect(gone).toEqual([]);
  });

  it.each([
    ["the key", "const f = (r) => r.system_key === 'ALUMNI';"],
    ["the constant", "function f(r) { return r === SystemRoleKeys.ALUMNI; }"],
    ["the lookup", 'const f = async (s) => s.getAlumniRoleId("ch-1");'],
    ["the old test", 'const f = (rbac) => rbac.isAlumni("ch-1", "u-1");'],
  ])("sees %s", (_what, source) => {
    expect([...readersIn("sample.ts", source)]).toEqual(["f"]);
  });

  it("reads no comment, and no other word for alumni", () => {
    expect(
      readersIn(
        "sample.ts",
        "// the ALUMNI role\nconst page = 'alumni'; const useAlumni = page;",
      ).size,
    ).toBe(0);
  });
});
