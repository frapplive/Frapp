import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";

// The UI lint rules (`packages/eslint-config/ui-rules.js`) have little or
// nothing to fire on in the real tree, so `npm run lint` stays green whether
// they work or not: a selector typo, or a later config object that replaces
// `no-restricted-syntax` for a glob, would switch a rule off silently. This
// lints small snippets through each app's real config, as if they were files
// at the given paths, and pins what fires where.
//
// It needs the installed ESLint and both apps' configs, so it runs in CI's
// lint job (`npm run check:ui-rules`).

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

const linters = new Map();
function linter(app) {
  if (!linters.has(app)) {
    linters.set(app, new ESLint({ cwd: path.join(REPO_ROOT, "apps", app) }));
  }
  return linters.get(app);
}

/** The UI-rule messages a snippet gets at `file` under `app`'s config. */
async function uiHits(app, file, code) {
  const eslint = linter(app);
  const filePath = path.join(REPO_ROOT, "apps", app, file);
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages
    .filter((m) => m.ruleId === "no-restricted-syntax")
    .map((m) => m.message);
}

const has = (hits, words) => hits.some((m) => m.includes(words));

const WEB_FILE = "components/zz-ui-rules-probe.tsx";
const MOBILE_FILE = "components/zz-ui-rules-probe.tsx";

test("web: each UI rule fires", async () => {
  const cases = [
    ['export const A = () => <p title="Party 🎉">x</p>;', "No emoji"],
    ["export const A = () => <p>Done ✅</p>;", "No emoji"],
    ['export const t = () => toast("Saved \\u{1F389}");', "No emoji"],
    ["export const t = (x: string) => `${x} \\u{1F525}`;", "No emoji"],
    ['export const A = () => <input type="time" />;', "native date or time"],
    ['export const A = () => <Input type={"date"} />;', "native date or time"],
    ["export const A = () => <select />;", "native <select>"],
    ['export const f = () => window.confirm("sure?");', "browser confirm"],
    ['export const f = () => globalThis.alert("x");', "browser confirm"],
    ['export const f = () => prompt("x");', "browser confirm"],
    [
      'export const A = () => <div className="z-50 max-h-[--radix-select-content-available-height]" />;',
      "bare --variable",
    ],
    ['export const c = cn("p-1", "data-[x]:origin-[--o]");', "bare --variable"],
    ["export const c = (x: string) => `${x} bg-[--accent]`;", "bare --variable"],
    ['export const c = "bg-[color:--accent] w-[length:--w]";', "bare --variable"],
    ["export const A = () => <MoreHorizontal />;", "One action menu"],
    [
      'import { ContextMenu } from "@/components/ui/context-menu";\nexport const A = ContextMenu;',
      "One action menu",
    ],
  ];
  for (const [code, words] of cases) {
    const hits = await uiHits("web", WEB_FILE, code);
    assert.ok(has(hits, words), `expected "${words}" for: ${code}\n${hits}`);
  }
});

test("web: what stays legal", async () => {
  const cases = [
    "export const A = () => <p>Done ✓ → © •</p>;",
    'export const A = () => <input type="text" />;',
    // The local name callers give useConfirmDialog's function.
    "export const f = async (confirm: () => Promise<boolean>) => confirm();",
    // Tailwind 4's spellings of a variable value.
    'export const A = () => <div className="max-h-(--h) origin-[var(--o)] bg-[color:var(--a)] data-[state=open]:p-1" />;',
  ];
  for (const code of cases) {
    const hits = await uiHits("web", WEB_FILE, code);
    assert.deepEqual(hits, [], `expected nothing for: ${code}`);
  }
});

test("web: a spec may hold members' emoji and quoted bare-variable classes, and nothing else", async () => {
  const spec = "components/zz-ui-rules-probe.spec.tsx";
  assert.deepEqual(
    await uiHits("web", spec, 'export const r = "\u{1F44D}";'),
    [],
  );
  assert.ok(
    has(
      await uiHits("web", spec, "export const A = () => <select />;"),
      "native <select>",
    ),
  );
  assert.deepEqual(
    await uiHits("web", spec, 'export const bad = "bg-[--accent]";'),
    [],
  );
});

test("web: a grandfathered file is excused from its one rule only", async () => {
  const file = "components/meetings/minutes-page.tsx";
  assert.deepEqual(
    await uiHits("web", file, 'export const A = () => <input type="date" />;'),
    [],
  );
  assert.ok(
    has(
      await uiHits("web", file, "export const A = () => <p>Hi 🎉</p>;"),
      "No emoji",
    ),
  );
});

test("mobile: emoji fires in screens and the keyboard module, not in specs", async () => {
  const code = 'export const label = "Live \u{26A1}";';
  assert.ok(has(await uiHits("mobile", MOBILE_FILE, code), "No emoji"));
  assert.ok(has(await uiHits("mobile", "lib/keyboard.tsx", code), "No emoji"));
  assert.deepEqual(
    await uiHits("mobile", "components/zz-ui-rules-probe.spec.tsx", code),
    [],
  );
});

test("mobile: the native-module guard still fires beside the UI rules", async () => {
  const code = 'export const load = () => import("expo-audio");';
  for (const file of [MOBILE_FILE, "components/zz-ui-rules-probe.spec.tsx"]) {
    assert.ok(
      has(await uiHits("mobile", file, code), "non-Expo-Go native module"),
      file,
    );
  }
});

test("web: the action menu's home draws its own ⋯", async () => {
  assert.deepEqual(
    await uiHits(
      "web",
      "components/shared/row-menu.tsx",
      "export const A = () => <MoreHorizontal />;",
    ),
    [],
  );
});

test("web: a page's views are never a boxed switch in its header", async () => {
  const cases = [
    'export const A = () => <PageActions><SegmentedChoice label="Whose tasks" options={[]} value="mine" onChange={() => {}} /></PageActions>;',
    // Nested under a gate or a fragment is still in the header.
    'export const A = () => <PageActions><Can permission="x"><><SegmentedChoice label="Show" /></></Can></PageActions>;',
    'export const A = () => <PageViews><SegmentedChoice label="Show" /></PageViews>;',
    'export const A = () => <PageActions><ListLayoutToggle screen="directory" /></PageActions>;',
  ];
  for (const code of cases) {
    assert.ok(
      has(await uiHits("web", WEB_FILE, code), "No boxed switch"),
      code,
    );
  }
  // The plain labels, and a short pick inside a form, stay legal.
  for (const code of [
    'export const A = () => <PageViews><ViewLabels label="Whose tasks" options={[]} value="mine" onChange={() => {}} /></PageViews>;',
    'export const A = () => <form><SegmentedChoice label="Repeat" options={[]} value="NONE" onChange={() => {}} /></form>;',
  ]) {
    assert.deepEqual(await uiHits("web", WEB_FILE, code), [], code);
  }
  // No file is excused: Tasks moved to the labels in #5947's sweep.
  assert.ok(
    has(
      await uiHits("web", "components/tasks/tasks-board.tsx", cases[0]),
      "No boxed switch",
    ),
  );
});

test("mobile: a screen's views are never a boxed switch in its header", async () => {
  const cases = [
    'export const A = () => <ScreenShell title="Tasks" headerAction={<Segmented options={[]} value="mine" onChange={() => {}} accessibilityLabel="Whose" />}><View /></ScreenShell>;',
    'export const A = () => <ScreenShell title="Tasks" back={BACK} backAction={<View><Segmented options={[]} /></View>}><View /></ScreenShell>;',
  ];
  for (const code of cases) {
    assert.ok(
      has(await uiHits("mobile", MOBILE_FILE, code), "No boxed switch"),
      code,
    );
  }
  assert.deepEqual(
    await uiHits(
      "mobile",
      MOBILE_FILE,
      'export const A = () => <ScreenShell title="Notifications" views={{ accessibilityLabel: "Show", options: [], value: "all", onChange: () => {} }}><Segmented options={[]} value="NONE" onChange={() => {}} accessibilityLabel="Repeat" /></ScreenShell>;',
    ),
    [],
  );
});

test("mobile: one action menu, never the system's", async () => {
  const cases = [
    'import { ActionSheetIOS } from "react-native";\nexport const a = ActionSheetIOS;',
    'import { showActionMenu } from "@/lib/action-menu";\nexport const a = showActionMenu;',
    'import { Alert } from "react-native";\nexport const f = () => Alert.alert("Pick", "", [{ text: "A" }, { text: "B" }, { text: "Cancel" }]);',
  ];
  for (const code of cases) {
    assert.ok(
      has(await uiHits("mobile", MOBILE_FILE, code), "One action menu"),
      code,
    );
  }
  // A notice or a yes/no confirm stays legal.
  assert.deepEqual(
    await uiHits(
      "mobile",
      MOBILE_FILE,
      'import { Alert } from "react-native";\nexport const f = () => Alert.alert("Delete?", "", [{ text: "Cancel" }, { text: "Delete" }]);',
    ),
    [],
  );
  // The system-menu grandfathering is gone (owner, 2026-11-20): the files
  // that held it fire like any other.
  assert.ok(
    has(
      await uiHits(
        "mobile",
        "lib/series-scope.ts",
        'import { Alert } from "react-native";\nexport const f = () => Alert.alert("Pick", "", [{ text: "A" }, { text: "B" }, { text: "Cancel" }]);',
      ),
      "One action menu",
    ),
  );
});

// The new tree's fence (UI cutover, #6440; `spec/ui/cutover.md`): only its own
// tokens. An arbitrary Tailwind value and a raw colour fail in the new tree
// and pass in legacy, which keeps its own rules until the flip deletes it.
/** Every message a snippet gets, with its rule, for the rules beyond syntax. */
async function allHits(app, file, code) {
  const eslint = linter(app);
  const filePath = path.join(REPO_ROOT, "apps", app, file);
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.map((m) => `${m.ruleId}: ${m.message}`);
}

const NEW_WEB_FILES = ["frapp/zz-ui-rules-probe.tsx", "app/(frapp)/x/zz-probe/page.tsx"];
const NEW_MOBILE_FILES = [
  "frapp/zz-ui-rules-probe.tsx",
  "app/(app)/(frapp)/x/zz-ui-rules-probe.tsx",
];

test("web new tree: tokens only", async () => {
  const cases = [
    ['export const A = () => <div className="fr:p-[13px]" />;', "No arbitrary Tailwind value"],
    ['export const A = () => <div className="fr:bg-[#111]" />;', "No arbitrary Tailwind value"],
    ["export const c = (x: string) => `${x} fr:w-(--w)`;", "No arbitrary Tailwind value"],
    ['export const A = () => <div style={{ color: "#0b0a0d" }} />;', "colour tokens only"],
    ['export const c = "rgb(0 0 0 / 0.5)";', "colour tokens only"],
    // A class the new sheet doesn't define: a legacy token, or a stock colour.
    ['export const A = () => <div className="bg-background" />;', "Unknown class"],
    ['export const A = () => <div className="fr:bg-red-500" />;', "Unknown class"],
  ];
  for (const file of NEW_WEB_FILES) {
    for (const [code, words] of cases) {
      const hits = await allHits("web", file, code);
      assert.ok(has(hits, words), `expected "${words}" in ${file} for: ${code}\n${hits}`);
    }
  }
  const legal = [
    'export const A = () => <div className="fr:bg-pane fr:p-4 fr:text-muted" />;',
    // A bracketed variant selects, it doesn't style; a link's anchor isn't a colour.
    'export const A = () => <a href="#add" className="fr:data-[state=open]:bg-held">x</a>;',
  ];
  for (const code of legal) {
    assert.deepEqual(await allHits("web", NEW_WEB_FILES[0], code), [], code);
  }
  // Legacy keeps its own rules: the same arbitrary value and hex pass there.
  assert.deepEqual(
    await uiHits(
      "web",
      WEB_FILE,
      'export const A = () => <div className="p-[13px]" style={{ color: "#0b0a0d" }} />;',
    ),
    [],
  );
});

test("mobile new tree: tokens only", async () => {
  const cases = [
    ['export const s = { color: "#0b0a0d" };', "colour tokens only"],
    ['export const s = { backgroundColor: "rgba(0, 0, 0, 0.5)" };', "colour tokens only"],
    ["export const s = { borderRadius: 12 };", "size tokens only"],
    ["export const s = { paddingHorizontal: 16 };", "size tokens only"],
    ["export const s = { marginTop: -4 };", "size tokens only"],
    ["export const s = { fontSize: 15 };", "size tokens only"],
  ];
  for (const file of NEW_MOBILE_FILES) {
    for (const [code, words] of cases) {
      const hits = await uiHits("mobile", file, code);
      assert.ok(has(hits, words), `expected "${words}" in ${file} for: ${code}\n${hits}`);
    }
  }
  // Zero is not a size, and a token is legal.
  assert.deepEqual(
    await uiHits(
      "mobile",
      NEW_MOBILE_FILES[0],
      "export const s = { margin: 0, padding: space(4), borderRadius: radius.pane };",
    ),
    [],
  );
  // The token sheet is where values are written; legacy keeps its own rules.
  const raw = 'export const s = { color: "#0b0a0d", borderRadius: 12 };';
  assert.deepEqual(await uiHits("mobile", "frapp/theme.ts", raw), []);
  assert.deepEqual(await uiHits("mobile", MOBILE_FILE, raw), []);
});
