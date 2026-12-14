import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CHAPTER_VOCABULARY_TERMS } from "@repo/hooks/chapter-tab";
import { featurePage, featureTabs } from "@repo/hooks/settings-feature-page";
import {
  SETTINGS_INDEX,
  settingEntryById,
  type SettingEntry,
  type SettingsPageId,
} from "@repo/hooks/settings-search";

/**
 * Each Settings screen on the phone draws what the index says lives on its
 * page (#7900), as web's `apps/web/frapp/settings/settings-drawn.spec.ts`
 * holds the window's pages: every entry has a mark (`settingTestId`, or
 * `Row`'s and `Group`'s `setting`) in the code of its page's screens, so an
 * entry no screen draws fails here.
 *
 * A page's code is every screen `BUILT_PAGE_SCREENS`
 * (`settings-page-screen.tsx`) draws for it, and what those import by a
 * relative path from the new tree, past the shared `frapp/ui` parts.
 */

const HERE = __dirname;
const FRAPP = path.resolve(HERE, "..");

/**
 * Entries the phone draws on no screen, each with why. An entry here is
 * still searched on the phone and still has a page there.
 */
const NOT_DRAWN: Readonly<Record<string, string>> = {
  "module-dues":
    "Dues is off for every chapter during the beta: its switch comes back with it.",
  "cancel-chapter":
    "Plan changes are the web dashboard's: Plan and billing on the phone reads the plan and says so.",
};

/**
 * Entries whose screen doesn't draw them yet: each one a gap, tracked on
 * #7900 until it is drawn or moved to NOT_DRAWN with a reason.
 */
const KNOWN_GAPS: Readonly<Record<string, string>> = {
  "module-reports":
    "#7900: Reports has no switch for its module on its page (web or phone).",
};

/** Drawn by the invoices rebuild (#7900), marked once it lands. */
const PENDING: readonly string[] = ["chapter-invoices", "my-invoices"];

/** A relative import from the new tree, as a file, else null. */
function resolve(from: string, spec: string): string | null {
  if (!spec.startsWith(".")) return null;
  const base = path.resolve(path.dirname(from), spec);
  for (const file of [`${base}.tsx`, `${base}.ts`]) {
    try {
      readFileSync(file);
      return file;
    } catch {
      // Not this extension.
    }
  }
  return null;
}

/** Some screens' code: their files and the new tree's files they import. */
function screensCode(entries: readonly string[]): string {
  const seen = new Set<string>();
  const queue = [...entries];
  let code = "";
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const text = readFileSync(file, "utf8");
    code += text;
    for (const match of text.matchAll(/from\s+"([^"]+)"/g)) {
      const next = resolve(file, match[1]!);
      if (
        next &&
        next.startsWith(FRAPP) &&
        !next.startsWith(path.join(FRAPP, "ui")) &&
        !next.endsWith(".spec.tsx")
      ) {
        queue.push(next);
      }
    }
  }
  return code;
}

/**
 * Each built page's screens, read off `BUILT_PAGE_SCREENS`: every screen
 * named in its line (a page may draw a list as a screen of its own).
 */
function pageFiles(): Map<string, string[]> {
  const source = readFileSync(
    path.join(HERE, "settings-page-screen.tsx"),
    "utf8",
  );
  const imports = new Map<string, string>();
  for (const match of source.matchAll(
    /import \{([^}]*)\} from "\.\/([\w-]+)";/g,
  )) {
    for (const name of match[1]!.split(",")) {
      const trimmed = name.trim();
      if (trimmed) imports.set(trimmed, match[2]!);
    }
  }
  const start = source.indexOf("export const BUILT_PAGE_SCREENS");
  const table = source.slice(start, source.indexOf("\n};\n", start));
  const files = new Map<string, string[]>();
  const keys = [...table.matchAll(/^ {2}"?([\w-]+)"?:/gm)];
  keys.forEach((key, index) => {
    const chunk = table.slice(key.index, keys[index + 1]?.index);
    const named = new Set<string>();
    for (const match of chunk.matchAll(/\b([A-Z]\w+)\b/g)) {
      const file = imports.get(match[1]!);
      if (file) named.add(path.join(HERE, `${file}.tsx`));
    }
    files.set(key[1]!, [...named]);
  });
  return files;
}

const FILES = pageFiles();
const CODE = new Map<string, string>();
function codeOf(page: string): string {
  if (!CODE.has(page)) CODE.set(page, screensCode(FILES.get(page)!));
  return CODE.get(page)!;
}

/** The entries some code marks by name. */
function marksIn(code: string): Set<string> {
  const ids = new Set<string>();
  for (const match of code.matchAll(
    /settingTestId\("([a-z0-9-]+)"\)|settingId\("([a-z0-9-]+)"\)|\bsetting(?:Id)?="([a-z0-9-]+)"/g,
  )) {
    ids.add((match[1] ?? match[2] ?? match[3])!);
  }
  return ids;
}

const FEATURE_CODE = readFileSync(
  path.join(HERE, "feature-page-screen.tsx"),
  "utf8",
);

/**
 * Drawn as one of a family the screen draws from a list: a module's switch
 * on a feature page (`FeaturePageScreen`, one per tab with a module), or a
 * chapter word on Vocabulary (one field per `CHAPTER_VOCABULARY_TERMS`).
 */
function drawnByFamily(entry: SettingEntry, code: string): boolean {
  const page = entry.home.page as SettingsPageId;
  if (entry.id.startsWith("module-")) {
    const key = entry.id.slice("module-".length);
    return (
      code.includes("<FeaturePageScreen") &&
      FEATURE_CODE.includes("setting={moduleSettingId(") &&
      featureTabs(featurePage(page)).some(
        (tab) => tab.module?.key === key && tab.id === entry.home.tab,
      )
    );
  }
  if (entry.id.startsWith("vocab-")) {
    const term = entry.id.slice("vocab-".length);
    return (
      code.includes("settingTestId(vocabularySettingId(term.id))") &&
      CHAPTER_VOCABULARY_TERMS.some((each) => each.id === term)
    );
  }
  return false;
}

describe("every Settings page draws its entries (phone)", () => {
  it("finds every page's screens", () => {
    expect(FILES.size).toBeGreaterThan(15);
    for (const entry of SETTINGS_INDEX) {
      expect(
        FILES.get(entry.home.page)?.length,
        entry.home.page,
      ).toBeGreaterThan(0);
    }
  });

  it.each(SETTINGS_INDEX.map((entry) => [entry.id, entry] as const))(
    "%s is drawn by its page",
    (id, entry) => {
      if (id in NOT_DRAWN || id in KNOWN_GAPS || PENDING.includes(id)) return;
      const code = codeOf(entry.home.page);
      expect(
        marksIn(code).has(id) || drawnByFamily(entry, code),
        `${id} (${entry.label}) has no setting mark on ${entry.home.page}`,
      ).toBe(true);
    },
  );

  it.each([...Object.keys(NOT_DRAWN), ...Object.keys(KNOWN_GAPS), ...PENDING])(
    "%s, set apart, is an entry and not marked",
    (id) => {
      const entry = settingEntryById(id);
      expect(entry, `${id} is no entry`).toBeDefined();
      if (PENDING.includes(id)) return;
      expect(marksIn(codeOf(entry!.home.page)).has(id)).toBe(false);
    },
  );

  it("marks only entries", () => {
    for (const [page] of FILES) {
      for (const id of marksIn(codeOf(page))) {
        expect(
          settingEntryById(id),
          `${id}, marked on ${page}, is no entry`,
        ).toBeDefined();
      }
    }
  });
});
