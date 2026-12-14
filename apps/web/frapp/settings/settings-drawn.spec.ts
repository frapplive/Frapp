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
 * Each page of the new Settings draws what the index says lives on it
 * (#7900). `packages/hooks/src/settings-registry.spec.ts` holds every
 * stored setting to an entry with a page; this holds every entry to a mark
 * (`settingMark`, `Row`'s `setting`) in the code of that page, so an entry
 * whose page never draws it fails here, as Dues amounts did before #7900:
 * it had an entry and a page and nothing on the page.
 *
 * A page's code is its file in `BUILT_PAGE_VIEWS` (`settings-window.tsx`)
 * and what it imports by a relative path from the new tree, past the
 * shared `frapp/ui` parts. The phone's `settings-drawn.spec.ts` holds its
 * screens to the same.
 */

const HERE = __dirname;
const FRAPP = path.resolve(HERE, "..");

/**
 * Entries no page of the window draws, each with why. An entry here is
 * still searched and still has a page; it is drawn by no control.
 */
const NOT_DRAWN: Readonly<Record<string, string>> = {
  "module-dues":
    "Dues is off for every chapter during the beta: its switch comes back with it.",
};

/**
 * Entries whose page doesn't draw them yet: each one a gap, tracked on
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

/** A page's own code: its file and the new tree's files it imports. */
function pageCode(entry: string): string {
  const seen = new Set<string>();
  const queue = [entry];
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

/** Each built page's file, read off the window's `BUILT_PAGE_VIEWS`. */
function pageFiles(): Map<string, string> {
  const window = readFileSync(path.join(HERE, "settings-window.tsx"), "utf8");
  const imports = new Map<string, string>();
  for (const match of window.matchAll(
    /import \{ (\w+) \} from "\.\/([\w-]+)";/g,
  )) {
    imports.set(match[1]!, match[2]!);
  }
  const views = window.slice(window.indexOf("BUILT_PAGE_VIEWS"));
  const files = new Map<string, string>();
  for (const match of views.matchAll(/^\s+"?([\w-]+)"?: (\w+),$/gm)) {
    const file = imports.get(match[2]!);
    if (file) files.set(match[1]!, path.join(HERE, `${file}.tsx`));
  }
  return files;
}

const FILES = pageFiles();
const CODE = new Map<string, string>();
function codeOf(page: string): string {
  if (!CODE.has(page)) CODE.set(page, pageCode(FILES.get(page)!));
  return CODE.get(page)!;
}

/** The entries a page's code marks by name. */
function marksIn(code: string): Set<string> {
  const ids = new Set<string>();
  for (const match of code.matchAll(
    /settingMark\("([a-z0-9-]+)"\)|settingId\("([a-z0-9-]+)"\)|\bsetting(?:Id)?="([a-z0-9-]+)"/g,
  )) {
    ids.add((match[1] ?? match[2] ?? match[3])!);
  }
  return ids;
}

const FEATURE_CODE = readFileSync(path.join(HERE, "feature-page.tsx"), "utf8");

/**
 * Drawn as one of a family the page draws from a list: a module's switch
 * on a feature page (`FeaturePage`, one per tab with a module), or a
 * chapter word on Vocabulary (one field per `CHAPTER_VOCABULARY_TERMS`).
 */
function drawnByFamily(entry: SettingEntry, code: string): boolean {
  const page = entry.home.page as SettingsPageId;
  if (entry.id.startsWith("module-")) {
    const key = entry.id.slice("module-".length);
    return (
      code.includes("<FeaturePage") &&
      FEATURE_CODE.includes("settingMark(moduleSettingId(") &&
      featureTabs(featurePage(page)).some(
        (tab) => tab.module?.key === key && tab.id === entry.home.tab,
      )
    );
  }
  if (entry.id.startsWith("vocab-")) {
    const term = entry.id.slice("vocab-".length);
    return (
      code.includes("settingMark(vocabularySettingId(term.id))") &&
      CHAPTER_VOCABULARY_TERMS.some((each) => each.id === term)
    );
  }
  return false;
}

/** Web draws what web opens: a phone-only entry has no web page to be on. */
const ON_WEB = SETTINGS_INDEX.filter(
  (entry) => entry.web || entry.newSettingsOnly || !entry.phone,
);

describe("every Settings page draws its entries (web)", () => {
  it("finds every page's code", () => {
    expect(FILES.size).toBeGreaterThan(15);
    for (const entry of ON_WEB) {
      expect(FILES.has(entry.home.page), entry.home.page).toBe(true);
    }
  });

  it.each(ON_WEB.map((entry) => [entry.id, entry] as const))(
    "%s is drawn by its page",
    (id, entry) => {
      if (id in NOT_DRAWN || id in KNOWN_GAPS || PENDING.includes(id)) return;
      const code = codeOf(entry.home.page);
      expect(
        marksIn(code).has(id) || drawnByFamily(entry, code),
        `${id} (${entry.label}) has no settingMark on ${entry.home.page}`,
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

  it("marks only entries, each on its own page", () => {
    for (const [page] of FILES) {
      for (const id of marksIn(codeOf(page))) {
        const entry = settingEntryById(id);
        expect(entry, `${id}, marked on ${page}, is no entry`).toBeDefined();
      }
    }
  });
});
