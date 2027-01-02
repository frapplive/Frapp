import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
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
/** Where each config lives: an app by its name, or the shared components. */
const home = (app) =>
  path.join(REPO_ROOT, app === "ui" ? "packages" : "apps", app);
function linter(app) {
  if (!linters.has(app)) {
    linters.set(app, new ESLint({ cwd: home(app) }));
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
    [
      "export const c = (x: string) => `${x} bg-[--accent]`;",
      "bare --variable",
    ],
    [
      'export const c = "bg-[color:--accent] w-[length:--w]";',
      "bare --variable",
    ],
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

test("mobile: the new tree and lib ask in Frapp's own dialog, never the system alert (#7947)", async () => {
  const code =
    'import { Alert } from "react-native";\nexport const f = () => Alert.alert("Delete?", "", [{ text: "Cancel" }, { text: "Delete" }]);';
  for (const file of [
    "frapp/zz-ui-rules-probe.tsx",
    "lib/zz-ui-rules-probe.ts",
  ]) {
    assert.ok(
      has(await uiHits("mobile", file, code), "Frapp's own dialog"),
      file,
    );
  }
  // The fallback where no dialog host is mounted, and today's frozen screens.
  for (const file of ["lib/ask.ts", MOBILE_FILE]) {
    assert.ok(
      !has(await uiHits("mobile", file, code), "Frapp's own dialog"),
      file,
    );
  }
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

// The new tree's fence (UI cutover, #6440): only its own tokens.
// What it leaves to review is in `spec/ui/cutover.md` § The fence. Each line of
// what it catches (`packages/eslint-config/ui-rules.js`) has a case here,
// firing in the new tree and not in legacy, which keeps its own rules until
// the sweep deletes it.

/** A snippet's fence messages (the syntax rules and the class check), with their rule. */
async function fenceHits(app, file, code) {
  const eslint = linter(app);
  const filePath = path.join(home(app), file);
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages
    .filter(
      (m) =>
        m.ruleId === "no-restricted-syntax" ||
        m.ruleId?.startsWith("better-tailwindcss/"),
    )
    .map((m) => `${m.ruleId}: ${m.message}`);
}

const NEW_WEB_FILES = [
  "frapp/zz-ui-rules-probe.tsx",
  "app/(frapp)/x/zz-probe/page.tsx",
];
const NEW_MOBILE_FILES = [
  "frapp/zz-ui-rules-probe.tsx",
  "app/(app)/(frapp)/x/zz-ui-rules-probe.tsx",
];

const div = (className) =>
  `export const A = () => <div className="${className}" />;`;

async function expectEach(app, files, cases) {
  for (const file of files) {
    for (const [code, words] of cases) {
      const hits = await fenceHits(app, file, code);
      assert.ok(
        has(hits, words),
        `expected "${words}" in ${file} for: ${code}\n${hits}`,
      );
    }
  }
}

async function expectNone(app, file, cases, hitsOf = fenceHits) {
  for (const code of cases) {
    assert.deepEqual(await hitsOf(app, file, code), [], code);
  }
}

const ARBITRARY = "No arbitrary Tailwind value";
const COLOUR = "colour tokens only";
const UNKNOWN = "Unknown class";

test("a shared component's two drawings keep their own app's rules", async () => {
  await expectEach(
    "ui",
    ["src/zz-probe/zz-probe.web.tsx"],
    [
      [div("fr:p-[13px]"), ARBITRARY],
      [div("fr:bg-background"), UNKNOWN],
      ['export const A = () => <div style={{ color: "#fff" }} />;', COLOUR],
      ["export const A = () => <p>Done ✅</p>;", "No emoji"],
    ],
  );
  await expectNone("ui", "src/zz-probe/zz-probe.web.tsx", [
    div("ui-zz-probe-box fr:mt-2"),
  ]);
  await expectEach(
    "ui",
    ["src/zz-probe/zz-probe.phone.tsx"],
    [
      ['export const s = { backgroundColor: "#fff" };', COLOUR],
      ["export const s = { fontSize: 13 };", "size tokens only"],
    ],
  );
});

test("the phone reaches the other thread by the names Worklets kept", async () => {
  const old = [
    [
      'import { runOnJS, withTiming } from "react-native-reanimated";\nexport const a = [runOnJS, withTiming];',
      "scheduleOnRN",
    ],
    [
      'import { runOnUI } from "react-native-worklets";\nexport const a = runOnUI;',
      "scheduleOnUI",
    ],
    ['export { runOnJS } from "react-native-reanimated";', "scheduleOnRN"],
  ];
  const legal = [
    'import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";\nexport const a = [scheduleOnRN, scheduleOnUI];',
    // A gesture's own switch, which shares the name.
    'import { Gesture } from "react-native-gesture-handler";\nexport const a = Gesture.Tap().runOnJS(true);',
  ];
  await expectEach(
    "mobile",
    [
      ...NEW_MOBILE_FILES,
      MOBILE_FILE,
      "lib/zz-ui-rules-probe.ts",
      "lib/keyboard.tsx",
    ],
    old,
  );
  await expectEach(
    "ui",
    [
      "src/zz-probe/zz-probe.phone.tsx",
      "src/zz-probe/zz-probe.model.ts",
      "src/zz-probe/zz-probe.spec.tsx",
    ],
    old,
  );
  await expectNone("mobile", NEW_MOBILE_FILES[0], legal);
  await expectNone("ui", "src/zz-probe/zz-probe.phone.tsx", legal);
});

test("web new tree: no arbitrary value, raw colour or unknown class", async () => {
  await expectEach("web", NEW_WEB_FILES, [
    [div("fr:p-[13px]"), ARBITRARY],
    [div("fr:bg-[#111]"), ARBITRARY],
    ["export const c = (x: string) => `${x} fr:w-(--w)`;", ARBITRARY],
    // No `-` before the bracket: an arbitrary property, with or without a
    // variant, and an arbitrary or variable alpha.
    [div("fr:[color:#111]"), ARBITRARY],
    [div("fr:[color:#111]"), COLOUR],
    [div("fr:[padding:13px]"), ARBITRARY],
    [div("fr:hover:[color:red]"), ARBITRARY],
    [div("fr:bg-pane/[0.37]"), ARBITRARY],
    [div("fr:bg-pane/(--x)"), ARBITRARY],
    // A constant is read like any other string.
    ['export const c = "fr:flex fr:[color:red]";', ARBITRARY],
    ['export const A = () => <div style={{ color: "#0b0a0d" }} />;', COLOUR],
    ['export const c = "rgb(0 0 0 / 0.5)";', COLOUR],
    // A class the new sheet doesn't define: a legacy token, or a stock colour.
    [div("bg-background"), UNKNOWN],
    [div("fr:bg-red-500"), UNKNOWN],
  ]);
  await expectNone("web", NEW_WEB_FILES[0], [
    div("fr:bg-pane fr:p-4 fr:text-text-muted"),
    // A bracketed variant selects, it doesn't style; a link's anchor isn't a
    // colour, and a route's `[id]` isn't a class.
    'export const A = () => <a href="#add" className="fr:data-[state=open]:bg-held">x</a>;',
    'export const A = () => <a href="/members/[id]" className="fr:group/row fr:p-2.5">x</a>;',
    'export const route = "/x/members/[id]/edit";',
  ]);
  // Legacy keeps its own rules: the same arbitrary value and hex pass there.
  assert.deepEqual(
    await uiHits(
      "web",
      WEB_FILE,
      'export const A = () => <div className="p-[13px] [color:#111] bg-pane/50 z-10" style={{ color: "#0b0a0d", padding: 13 }} />;',
    ),
    [],
  );
});

test("web new tree: no alpha after a slash, and no bare number for motion, a layer or an opacity", async () => {
  const MODIFIER = 'No number after "/"';
  const BARE = "No bare number";
  await expectEach("web", NEW_WEB_FILES, [
    [div("fr:bg-pane/50"), MODIFIER],
    [div("fr:hover:text-text/70"), MODIFIER],
    [div("fr:border-line/5"), MODIFIER],
    [div("fr:duration-150"), BARE],
    [div("fr:delay-75"), BARE],
    [div("fr:z-10"), BARE],
    [div("fr:-z-10"), BARE],
    [div("fr:opacity-50"), BARE],
    [div("fr:hover:opacity-50"), BARE],
    [div("fr:backdrop-opacity-50"), BARE],
    ['export const FADE_CLASS = "fr:transition fr:duration-150";', BARE],
  ]);
  // The syntax rules only: the named steps arrive with the tokens (#6444), so
  // the class check doesn't know them yet.
  await expectNone(
    "web",
    NEW_WEB_FILES[0],
    [
      // A fraction is a layout, not an alpha.
      div("fr:w-1/2 fr:basis-2/3 fr:-translate-x-1/2 fr:aspect-16/9"),
      div("fr:duration-micro fr:delay-micro fr:z-float fr:opacity-disabled"),
      // Not restricted: border, outline and ring widths, grid columns, line
      // clamps, and the spacing scale.
      div(
        "fr:border-2 fr:outline-2 fr:ring-2 fr:grid-cols-3 fr:line-clamp-2 fr:w-67 fr:p-2.5",
      ),
    ],
    uiHits,
  );
});

test("web new tree: a style object, an SVG's paint and a colour keyword", async () => {
  const STYLE = "a style object carries only values the code works out";
  const PAINT = "No raw paint on an SVG";
  await expectEach("web", NEW_WEB_FILES, [
    ['export const A = () => <div style={{ color: "white" }} />;', STYLE],
    ["export const A = () => <div style={{ padding: 13 }} />;", STYLE],
    ['export const A = () => <div style={{ padding: "13px" }} />;', STYLE],
    ["export const A = () => <div style={{ borderRadius: 7 }} />;", STYLE],
    ["export const A = () => <div style={{ top: -4 }} />;", STYLE],
    ["export const A = () => <div style={{ width: `13px` }} />;", STYLE],
    ['export const A = () => <div style={{ display: "none" }} />;', STYLE],
    [
      'export const A = () => <div style={{ background: "linear-gradient(red, blue)" }} />;',
      STYLE,
    ],
    [
      "export const A = ({ on }: { on: boolean }) => <div style={{ margin: on ? 12 : 16 }} />;",
      STYLE,
    ],
    [
      "export const A = ({ h }: { h: number }) => <div style={{ height: h + 8 }} />;",
      STYLE,
    ],
    ['export const A = () => <svg><path fill="black" /></svg>;', PAINT],
    ['export const A = () => <svg><path stroke="tomato" /></svg>;', PAINT],
    ['export const A = () => <svg><stop stopColor={"#fff"} /></svg>;', PAINT],
    ['export const A = () => <svg><feFlood floodColor="red" /></svg>;', PAINT],
    // A colour keyword under a key or a prop that takes a colour.
    ['export const tone = { color: "white" };', COLOUR],
    ['export const tone = { "background": "black" };', COLOUR],
    [
      'export const tone = (on: boolean) => ({ borderColor: on ? "tomato" : undefined });',
      COLOUR,
    ],
    ['export const A = () => <i color="tomato" />;', COLOUR],
  ]);
  await expectNone("web", NEW_WEB_FILES[0], [
    // What the code works out, zero, and a read of a token.
    "export const A = ({ h, on }: { h: number; on: boolean }) => <div style={{ height: h, width: `${h}px`, top: 0, left: on ? h : 0 }} />;",
    'export const A = () => <div style={{ color: "currentColor", background: "transparent", outlineColor: "var(--fr-color-line)" }} />;',
    'export const A = () => <svg><path fill="none" stroke="currentColor" strokeWidth={1.5} /><rect fill="url(#fade)" /></svg>;',
    // The word is only a colour where a colour goes.
    'export const copy = "white"; export const v = { variant: "red", color: "primary", label: "Black" };',
    'export const A = () => <i aria-label="white" />;',
  ]);
});

test("web new tree: a class reaches a className only from where lint reads it", async () => {
  const UNREAD = "Lint can't read the classes";
  const A = "export const A = ({ on }: { on: boolean }) =>";
  await expectEach("web", NEW_WEB_FILES, [
    // A constant named for what it holds is read, whatever its shape.
    [
      'const ROW_CLASS = "bg-background fr:flex"; export const A = () => <div className={ROW_CLASS} />;',
      UNKNOWN,
    ],
    [
      'const rowClasses = { on: "fr:flex shadow-lg", off: "fr:hidden" }; ' +
        `${A} <div className={on ? rowClasses.on : rowClasses.off} />;`,
      UNKNOWN,
    ],
    [
      'const rowClass = (on: boolean) => (on ? "fr:flex shadow-lg" : "fr:hidden"); ' +
        `${A} <div className={rowClass(on)} />;`,
      UNKNOWN,
    ],
    [
      'const ROWS = [{ label: "Messages", rowClass: "bg-background" }]; export const A = () => <>{ROWS.map((row) => <p key={row.label} className={row.rowClass}>{row.label}</p>)}</>;',
      UNKNOWN,
    ],
    // The helpers the plugin knows.
    [`${A} <div className={cn("fr:flex", on && "bg-background")} />;`, UNKNOWN],
    [`${A} <div className={clsx("fr:flex", { "shadow-lg": on })} />;`, UNKNOWN],
    [
      'const buttonClass = cva("fr:flex bg-background", { variants: { size: { sm: "fr:p-1" } } }); export const A = () => <button className={buttonClass({ size: "sm" })} />;',
      UNKNOWN,
    ],
    [
      'const buttonClass = cva("fr:flex", { variants: { size: { sm: "shadow-lg" } } }); export const A = () => <button className={buttonClass({ size: "sm" })} />;',
      UNKNOWN,
    ],
    ['export const A = () => <Row iconClassName="bg-background" />;', UNKNOWN],
    // Anything else can't feed a className: lint would never see inside it.
    [
      'const ROW = "bg-background"; export const A = () => <div className={ROW} />;',
      UNREAD,
    ],
    [
      `const ROW = "bg-background"; ${A} <div className={on ? ROW : "fr:flex"} />;`,
      UNREAD,
    ],
    [
      `const ROW = "bg-background"; ${A} <div className={cn("fr:flex", on && ROW)} />;`,
      UNREAD,
    ],
    [
      'const ROW = "bg-background"; export const A = () => <div className={`fr:flex ${ROW}`} />;',
      UNREAD,
    ],
    [
      'const row = { look: "bg-background" }; export const A = () => <div className={row.look} />;',
      UNREAD,
    ],
    [
      'const look = () => "bg-background"; export const A = () => <div className={look()} />;',
      UNREAD,
    ],
    [
      'const button = cva("fr:flex"); export const A = () => <button className={button()} />;',
      UNREAD,
    ],
    [
      'function rowClass(on: boolean) { return on ? "bg-background" : "fr:flex"; } ' +
        `${A} <div className={rowClass(on)} />;`,
      UNREAD,
    ],
  ]);
  await expectNone("web", NEW_WEB_FILES[0], [
    'const ROW_CLASS = "fr:flex fr:bg-pane"; export const A = () => <div className={ROW_CLASS} />;',
    // A component passes its own `className` prop on.
    'export const A = ({ className, on }: { className?: string; on: boolean }) => <div className={cn("fr:flex", on ? "fr:bg-pane" : undefined, className)} />;',
    'export const A = (props: { className?: string }) => <div className={props.className ?? "fr:flex"} />;',
    // A condition is not a class.
    'const ROWS = [{ label: "Messages", href: "/messages" }]; export const A = ({ at }: { at: string }) => <>{ROWS.map((row) => <a key={row.href} href={row.href} className={row.href === at ? "fr:text-accent-text" : "fr:text-text-muted"}>{row.label}</a>)}</>;',
  ]);
  // Legacy names its constants as it likes.
  assert.deepEqual(
    await uiHits(
      "web",
      WEB_FILE,
      'const ROW = "bg-background"; export const A = () => <div className={ROW} />;',
    ),
    [],
  );
});

test("web new tree: only the Glass primitive names the chrome-glass tokens", async () => {
  const GLASS = "Only the Glass primitive draws glass";
  const cases = [
    div("fr:bg-chrome-glass"),
    div("fr:border fr:border-chrome-glass-edge fr:backdrop-blur-chrome-glass"),
    div("fr:supports-backdrop-filter:bg-chrome-glass"),
    'const BAR_CLASS = "fr:flex fr:bg-chrome-glass-sheen"; export const A = () => <div className={BAR_CLASS} />;',
    'export const c = (on: boolean) => cn(`fr:flex ${on ? "fr:p-2" : ""} fr:bg-chrome-glass-solid`);',
    // Read as a variable, it is the same recipe written a second time.
    'export const A = () => <div style={{ background: "var(--fr-color-chrome-glass)" }} />;',
  ];
  await expectEach(
    "web",
    NEW_WEB_FILES,
    cases.map((code) => [code, GLASS]),
  );
  // The primitive itself: excused from this rule, held to every other.
  const GLASS_FILE = "src/glass/glass.web.tsx";
  for (const code of cases) {
    const hits = await fenceHits("ui", GLASS_FILE, code);
    assert.ok(
      !has(hits, GLASS),
      `${GLASS_FILE} must be excused for: ${code}\n${hits}`,
    );
  }
  await expectNone("ui", GLASS_FILE, [
    div(
      "fr:border fr:border-chrome-glass-edge fr:bg-chrome-glass fr:bg-chrome-glass-sheen fr:backdrop-blur-chrome-glass",
    ),
  ]);
  await expectEach(
    "ui",
    [GLASS_FILE],
    [
      [div("fr:bg-chrome-glass fr:p-[13px]"), ARBITRARY],
      [div("fr:bg-chrome-glass bg-background"), UNKNOWN],
      ['export const A = () => <div style={{ color: "#0b0a0d" }} />;', COLOUR],
      [
        'const ROW = "fr:bg-chrome-glass"; export const A = () => <div className={ROW} />;',
        "Lint can't read the classes",
      ],
    ],
  );
  // A neighbour of the primitive is not the primitive.
  await expectEach(
    "ui",
    ["src/glass/glass-bar.web.tsx", "src/plate/plate.web.tsx"],
    [[div("fr:bg-chrome-glass"), GLASS]],
  );
  // Solid surfaces stay legal everywhere in the new tree.
  await expectNone("web", NEW_WEB_FILES[0], [
    div("fr:bg-float fr:shadow-float fr:border fr:border-line-strong"),
  ]);
  // Legacy keeps its own rules, and has no such token to name.
  assert.deepEqual(
    await uiHits("web", WEB_FILE, div("fr:bg-chrome-glass chrome-glass")),
    [],
  );
});

test("web new tree: no browser tooltip from a title attribute", async () => {
  const TIP = "No browser tooltip in the new tree";
  const cases = [
    'export const A = () => <button title="Mute" />;',
    "export const A = ({ word }: { word: string }) => <span title={word} />;",
    'export const A = () => <a href="/x" title="Open">Open</a>;',
    'import * as Popover from "@radix-ui/react-popover"; export const A = () => <Popover.Trigger title="Filter" />;',
  ];
  await expectEach(
    "web",
    NEW_WEB_FILES,
    cases.map((code) => [code, TIP]),
  );
  // A component's own `title` is its heading, not the browser's tooltip.
  await expectNone("web", NEW_WEB_FILES[0], [
    'export const A = () => <PaneHeader title="Members" />;',
    "export const A = () => <Dialog.Title>Delete</Dialog.Title>;",
  ]);
  // Legacy keeps its own rules.
  assert.deepEqual(await uiHits("web", WEB_FILE, cases[0]), []);
});

test("web new tree: only the shared menu draws a ⋯, and the message names it", async () => {
  const MORE = "MoreMenu from @repo/ui/web/menu";
  const LEGACY_MORE = "@/components/shared/row-menu";
  const code =
    'export const A = ({ on }) => <button aria-label="More"><Symbol name={on ? "settings" : "more"} /></button>;';
  const shared =
    'export const A = () => <><IconButton label="More" symbol="more" /><Button label="More" symbol="more" /></>;';
  for (const file of NEW_WEB_FILES) {
    const hits = await fenceHits("web", file, code);
    assert.ok(
      has(hits, MORE),
      `${file} must name the new tree's menu\n${hits}`,
    );
    // The shared buttons take the symbol by its name.
    const given = await fenceHits("web", file, shared);
    assert.equal(
      given.filter((hit) => hit.includes(MORE)).length,
      2,
      `${file} must catch a shared button too\n${given}`,
    );
    // The current app's rule names a component the fence forbids here.
    assert.ok(
      !has(hits, LEGACY_MORE),
      `${file} must not point at legacy\n${hits}`,
    );
  }
});

test("new tree: a symbol is drawn by its meaning, never from an icon set (#7952)", async () => {
  const ICON = "Draw a symbol by its meaning";
  await expectEach("web", NEW_WEB_FILES, [
    [
      'import { Palette } from "lucide-react"; export const A = () => <Palette />;',
      ICON,
    ],
    [
      'import Palette from "lucide-react/dist/esm/icons/palette"; export const A = () => <Palette />;',
      ICON,
    ],
  ]);
  await expectEach("mobile", NEW_MOBILE_FILES, [
    [
      'import { Palette } from "lucide-react-native"; export const A = () => <Palette />;',
      ICON,
    ],
    [
      'import Palette from "lucide-react-native/icons/palette"; export const A = () => <Palette />;',
      ICON,
    ],
    [
      'import { Feather } from "@expo/vector-icons"; export const A = () => <Feather name="edit-2" />;',
      ICON,
    ],
  ]);
});

test("web new tree: a link, a router and an address are the shared ones, which know the page they are in (#9423)", async () => {
  await expectEach("web", NEW_WEB_FILES, [
    [
      'import Link from "next/link"; export const A = () => <Link href="/chat">Chat</Link>;',
      "Link comes from @repo/ui/web/page-move",
    ],
    [
      'import { useRouter } from "next/navigation"; export const useA = () => useRouter();',
      "useRouter comes from @repo/ui/web/page-move",
    ],
    [
      'import { usePathname } from "next/navigation"; export const useA = () => usePathname();',
      "usePathname and useSearchParams come from @repo/ui/web/page-move",
    ],
    [
      'import { useSearchParams } from "next/navigation"; export const useA = () => useSearchParams();',
      "usePathname and useSearchParams come from @repo/ui/web/page-move",
    ],
  ]);
});

test("web new tree: a row is scrolled within its own list, never with scrollIntoView", async () => {
  const SCROLL = "Scroll a row with scrollWithin";
  await expectEach("web", NEW_WEB_FILES, [
    [
      'export const go = (node: Element) => node.scrollIntoView({ block: "center" });',
      SCROLL,
    ],
    ["export const go = (node?: Element) => node?.scrollIntoView();", SCROLL],
  ]);
  // Scrolling a list itself stays legal.
  await expectNone("web", NEW_WEB_FILES[0], [
    "export const go = (node: HTMLElement) => node.scrollTo({ top: 0 });",
  ]);
});

// #6685: a number written as a prop or into a time-or-distance constant,
// and a spacing step used as a glyph's, a target's or a control's size.
const NUMBER_PROP = "No number written as a prop";
const NUMBER_CONSTANT = "No time or distance written into a constant";
const WEB_SIZE_STEP = "No spacing step as a glyph's";
const PHONE_SIZE_STEP = "No spacing step as a size";

test("new tree: no number written as a prop, on either app", async () => {
  const cases = [
    ["export const A = () => <Menu sideOffset={6} />;", NUMBER_PROP],
    ["export const A = () => <Toast duration={5000} />;", NUMBER_PROP],
    ["export const A = () => <Pop offset={-4} />;", NUMBER_PROP],
    ["export const A = () => <Pop offset={0.5} />;", NUMBER_PROP],
    ["export const A = () => <Pop offset={6 as const} />;", NUMBER_PROP],
    [
      "export const A = (on: boolean) => <Face delayMs={on ? 300 : 0} />;",
      NUMBER_PROP,
    ],
    ["export const A = (n?: number) => <Glyph size={n ?? 22} />;", NUMBER_PROP],
  ];
  await expectEach("web", NEW_WEB_FILES, cases);
  await expectEach("mobile", NEW_MOBILE_FILES, cases);
  const legal = [
    "export const A = () => <Menu sideOffset={0} />;",
    "export const A = () => <Menu sideOffset={float.offset} />;",
    "export const A = () => <Text numberOfLines={2} />;",
    "export const A = () => <textarea rows={1} />;",
    "export const A = () => <span tabIndex={-1} />;",
    "export const A = () => <Filter count={3} />;",
    "export const A = () => <svg strokeWidth={1.7} />;",
    'export const A = () => <Stop offset="1" stopOpacity={1} />;',
    'export const A = () => <Pick disabled={true} label="5" />;',
    "export const A = (a: number) => <Bar shown={a > 3} />;",
    // A number deeper in than the prop's own value is its own rules' business.
    "export const A = (p: boolean) => <V onPress={() => go(p ? 2 : 1)} />;",
    // How a touch behaves, and a glyph's own drawing.
    "export const A = () => <S scrollEventThrottle={16} delayLongPress={300} />;",
    "export const A = () => <Circle r={4} cx={10} cy={10} />;",
  ];
  await expectNone("web", NEW_WEB_FILES[0], legal);
  await expectNone("mobile", NEW_MOBILE_FILES[0], [
    ...legal,
    // On the phone an opacity in a style is not a size key (web's style rule
    // reads it there instead).
    "export const A = (p: boolean) => <V style={{ opacity: p ? 0.5 : 1 }} />;",
  ]);
  // Legacy keeps its own rules.
  await expectNone("web", WEB_FILE, [cases[0][0]], uiHits);
  await expectNone("mobile", MOBILE_FILE, [cases[0][0]], uiHits);
});

test("new tree: no time or distance written into a module constant", async () => {
  const cases = [
    [
      "const TOAST_DURATION_MS = 5000;\nexport const t = TOAST_DURATION_MS;",
      NUMBER_CONSTANT,
    ],
    ["export const WORD_MILLISECONDS = 2400;", NUMBER_CONSTANT],
    ["export const hoverDelay = 400;", NUMBER_CONSTANT],
    ["export const SIDE_OFFSET = 6;", NUMBER_CONSTANT],
    ["export const ROW_PX = 32;", NUMBER_CONSTANT],
    ["export const LIFE_MS = 5 * 1000;", NUMBER_CONSTANT],
    ["export const TOAST_DURATION_MS = 5000 as const;", NUMBER_CONSTANT],
    [
      "export const SIDE_OFFSET = 6 as const satisfies number;",
      NUMBER_CONSTANT,
    ],
    ["export const PULL_OFFSET = -12;", NUMBER_CONSTANT],
    ["export const LIFE_MS = 5 * 60 * 1000;", NUMBER_CONSTANT],
  ];
  await expectEach("web", NEW_WEB_FILES, cases);
  await expectEach("mobile", NEW_MOBILE_FILES, cases);
  const legal = [
    // A count, by its name.
    "export const FACES_SHOWN = 3;",
    // How the app behaves, not how it looks.
    "export const RECHECK_MS = 60 * 60 * 1000;",
    "export const POLL_INTERVAL_MS = 2000;",
    "export const DECIDE_TIMEOUT_MS = 4000;",
    // Read from a token, or worked out from them.
    "export const LIFE_MS = timing.toast;",
    "export const ROW_PX = space[2] + space[1];",
    // Not a module constant: a function's own working.
    "export function f() { const waitMs = 30; return waitMs; }",
  ];
  await expectNone("web", NEW_WEB_FILES[0], legal);
  await expectNone("mobile", NEW_MOBILE_FILES[0], legal);
  await expectNone("web", WEB_FILE, [cases[1][0]], uiHits);
  await expectNone("mobile", MOBILE_FILE, [cases[1][0]], uiHits);
});

test("web new tree: no spacing step as a glyph's, a target's or a control's size", async () => {
  await expectEach("web", NEW_WEB_FILES, [
    [div("fr:size-4.5"), WEB_SIZE_STEP],
    [div("fr:size-5 fr:grid"), WEB_SIZE_STEP],
    [div("fr:size-0.5"), WEB_SIZE_STEP],
    [div("fr:size-6"), WEB_SIZE_STEP],
    [div("fr:grid fr:h-5 fr:w-5"), WEB_SIZE_STEP],
    [div("fr:w-4 fr:shrink-0 fr:h-4"), WEB_SIZE_STEP],
    [div("fr:grid fr:[&>svg]:size-3.5"), WEB_SIZE_STEP],
    [div("fr:hover:size-2"), WEB_SIZE_STEP],
    [div("fr:h-8"), WEB_SIZE_STEP],
    [div("fr:min-h-8 fr:flex"), WEB_SIZE_STEP],
  ]);
  await expectNone("web", NEW_WEB_FILES[0], [
    div("fr:size-icon"),
    div("fr:size-icon-small"),
    div("fr:size-dot"),
    // A tile larger than any symbol: review's call.
    div("fr:size-16"),
    div("fr:h-5 fr:w-10"),
    div("fr:size-full"),
    div("fr:size-0"),
    div("fr:size-1/2"),
    div("fr:min-h-0 fr:min-w-0"),
    div("fr:h-control-small"),
    // One side only: a hairline's length, a bar's width. Review's call.
    div("fr:h-4 fr:w-px"),
    div("fr:w-1"),
  ]);
  await expectNone("web", WEB_FILE, [div("size-4 h-8")], uiHits);
});

test("mobile new tree: no spacing step as a box's size", async () => {
  await expectEach("mobile", NEW_MOBILE_FILES, [
    [
      "export const s = { width: space[5], height: space[5] };",
      PHONE_SIZE_STEP,
    ],
    [
      "export const s = { height: space[2], gap: space[1], width: space[2] };",
      PHONE_SIZE_STEP,
    ],
    ["export const s = { minHeight: space[8] };", PHONE_SIZE_STEP],
    ["export const s = { height: space[8] };", PHONE_SIZE_STEP],
  ]);
  await expectNone("mobile", NEW_MOBILE_FILES[0], [
    "export const s = { width: size.icon, height: size.icon };",
    "export const s = { width: space[16], height: space[16] };",
    "export const s = { minHeight: size.controlSmall };",
    // One side only: a skeleton bar, a hairline.
    "export const s = { height: space[2] };",
    "export const s = { height: space[4], width: StyleSheet.hairlineWidth };",
    "export const s = { padding: space[2], gap: space[2] };",
  ]);
  await expectNone(
    "mobile",
    MOBILE_FILE,
    ["export const s = { width: space[5], height: space[5] };"],
    uiHits,
  );
});

/** The messages `frapp/controls-share-a-size` gives a snippet at `file`. */
async function sizeHits(app, file, code) {
  const [result] = await linter(app).lintText(code, {
    filePath: path.join(REPO_ROOT, "apps", app, file),
  });
  return result.messages
    .filter((m) => m.ruleId === "frapp/controls-share-a-size")
    .map((m) => m.message);
}

test("mobile new tree: a part with its own inset is in no box that adds it again", async () => {
  const insetHits = async (code) => {
    const [result] = await linter("mobile").lintText(
      `const styles = StyleSheet.create({
        inset: { gap: space[2], paddingHorizontal: size.screenInset },
        gone: { marginLeft: size.screenInset },
        plain: { gap: space[2] },
      });
      export const A = () => ${code};`,
      { filePath: path.join(REPO_ROOT, "apps/mobile", NEW_MOBILE_FILES[0]) },
    );
    return result.messages.filter((m) => m.ruleId === "phone-inset/own-inset");
  };
  const card = '<ErrorCard title="Couldn\'t load" />';
  for (const code of [
    `<View style={styles.inset}>${card}</View>`,
    `<InRoom style={[styles.plain, styles.gone]}><EmptyLine line="Gone" /></InRoom>`,
    `<View style={failed && styles.inset}>${card}</View>`,
    `<View style={{ paddingHorizontal: size.screenInset }}>${card}</View>`,
    // However it is drawn, and however far down.
    `<View style={styles.inset}>{failed ? ${card} : <Button label="Save" />}</View>`,
    `<View style={styles.inset}>{failed && <>${card}</>}</View>`,
    `<View style={styles.inset}>{list.map((x) => <Group key={x}>{x}</Group>)}</View>`,
    `<View style={styles.inset}><View style={styles.plain}>${card}</View></View>`,
  ]) {
    assert.equal((await insetHits(code)).length, 1, code);
  }
  for (const code of [
    `<AtInset style={styles.plain}>${card}</AtInset>`,
    `<View style={styles.inset}><AtInset>${card}</AtInset></View>`,
    `<View style={styles.plain}>${card}</View>`,
    `<View style={styles.inset}><Button label="Save" /></View>`,
    // Handed to a sheet or in a prop, it isn't in the box.
    `<View style={styles.inset}><Sheet>${card}</Sheet></View>`,
    `<Pane style={styles.inset} over={${card}} />`,
  ]) {
    assert.deepEqual(await insetHits(code), [], code);
  }
});

test("phone: a View that switches what gives it a native view keeps one (#7504)", async () => {
  const ownViewHits = async (app, file, view) => {
    const [result] = await linter(app).lintText(
      `const styles = StyleSheet.create({
        plain: { gap: space[2] },
        dim: { opacity: opacity.disabled },
        gone: { display: "none" },
        over: { zIndex: 1 },
      });
      export const A = () => ${view};`,
      { filePath: path.join(home(app), file) },
    );
    return result.messages.filter(
      (m) => m.ruleId === "phone-own-view/switched",
    );
  };
  const places = [
    ["mobile", MOBILE_FILE],
    ...NEW_MOBILE_FILES.map((file) => ["mobile", file]),
    ["ui", "src/bar/bar.phone.tsx"],
  ];
  for (const [app, file] of places) {
    for (const view of [
      '<View pointerEvents={on ? "auto" : "none"} />',
      "<View accessibilityElementsHidden={on} />",
      '<View importantForAccessibility={on ? "no-hide-descendants" : "auto"} />',
      "<View aria-hidden={!on}>{null}</View>",
      "<View accessible={Boolean(label)} />",
      "<View onTouchStart={on ? go : undefined} />",
      "<View style={[styles.plain, on && styles.dim]} />",
      "<View style={[styles.plain, on ? styles.gone : null]} />",
      "<View style={on ? styles.over : styles.plain} />",
      "<View style={{ opacity: on ? 1 : opacity.disabled }} />",
      // Kept only some of the time is not kept.
      "<View collapsable={on} accessibilityElementsHidden={on} />",
    ]) {
      const hits = await ownViewHits(app, file, view);
      assert.equal(hits.length, 1, `${file}: ${view}`);
    }
  }
  for (const view of [
    "<View collapsable={false} accessibilityElementsHidden={on} />",
    "<View collapsable={false} style={on && styles.dim} />",
    // Always the same, so nothing in it ever moves.
    '<View pointerEvents="none" accessibilityElementsHidden />',
    "<View accessibilityElementsHidden={true} />",
    '<View pointerEvents="none" style={on && styles.dim} />',
    "<View style={[styles.dim, on && styles.plain]} />",
    "<View onTouchStart={go} />",
    // Reanimated and Pressable keep every view of their own.
    '<Animated.View pointerEvents={on ? "auto" : "none"} />',
    "<Pressable style={on && styles.dim} />",
  ]) {
    assert.deepEqual(await ownViewHits("mobile", MOBILE_FILE, view), [], view);
  }
});

test("mobile new tree: controls side by side share one height (#8315)", async () => {
  const SHARE = "Controls side by side share one height";
  for (const file of NEW_MOBILE_FILES) {
    for (const code of [
      'export const A = () => <View><Button size="small" label="a" onPress={f} /><Picker label="b" /></View>;',
      'export const A = () => <><Button label="a" onPress={f} /><IconButton size="small" symbol="close" label="c" onPress={f} /></>;',
      // A number box and a chip that is pressed or taken away are 32 (#8731).
      'export const A = () => <View><NumberField label="a" value={v} onChange={f} /><Choice label="b" /></View>;',
      'export const A = () => <View><Chip label="a" onPress={f} /><Button label="b" onPress={f} /></View>;',
      'export const A = () => <View><Chip label="a" onRemove={f} /><Picker label="b" /></View>;',
      // A control inside a component: the kit's by name, a file's own by
      // what it returns.
      'export const A = () => <View><CopyWordsButton value="a" /><Button label="b" onPress={f} /></View>;',
      'function Resend() { const f = useF(); return <Button size="small" label="a" onPress={f} />; }\nexport const A = () => <View><Resend /><Button label="b" onPress={f} /></View>;',
    ]) {
      assert.ok(
        has(await sizeHits("mobile", file, code), SHARE),
        `${file}: ${code}`,
      );
    }
  }
  await expectNone(
    "mobile",
    NEW_MOBILE_FILES[0],
    [
      'export const A = () => <View><Button size="small" label="a" onPress={f} /><Picker size="small" label="b" /></View>;',
      'export const A = () => <View><Button label="a" onPress={f} /><Picker label="b" lead={<Face size="small" />} /></View>;',
      'export const A = () => <View><Button size="small" label="a" onPress={f} /><View><Picker label="b" /></View></View>;',
      'export const A = () => <View><Button size={step} label="a" onPress={f} /><Picker label="b" /></View>;',
      // A chip that only says something, a control that matches, and a
      // component that returns one thing or another.
      'export const A = () => <View><Chip label="a" /><Button label="b" onPress={f} /></View>;',
      'export const A = () => <View><NumberField label="a" value={v} onChange={f} /><Choice size="small" label="b" /></View>;',
      'function Resend() { return <Button size="small" label="a" onPress={f} />; }\nexport const A = () => <View><Resend /><Chip label="b" onPress={f} /></View>;',
      'function One({ on }) { if (on) return <Button size="small" label="a" onPress={f} />; return <Text>a</Text>; }\nexport const A = () => <View><One /><Button label="b" onPress={f} /></View>;',
    ],
    sizeHits,
  );
  // Only the new tree, and never a spec.
  await expectNone(
    "mobile",
    MOBILE_FILE,
    [
      'export const A = () => <View><Button size="small" label="a" onPress={f} /><Picker label="b" /></View>;',
    ],
    sizeHits,
  );
});

test("web new tree: controls side by side in a row share one height (#8315)", async () => {
  const SHARE = "Controls side by side share one height";
  const file = "frapp/directory/x.tsx";
  for (const code of [
    // A Button is base (36) and a Picker small (32) with none written.
    'export const A = () => <div className="fr:flex fr:gap-2"><Button>a</Button><Picker label="b" /></div>;',
    'export const A = () => <span className={cn("fr:inline-flex fr:gap-2", x)}><TextField size="base" /><IconButton size="small" label="c" /></span>;',
    'export const A = () => <div className="fr:flex fr:gap-2"><CopyWordsButton value="a" /><Button>b</Button></div>;',
    'function Resend() { return <Button size="small">a</Button>; }\nexport const A = () => <div className="fr:flex fr:gap-2"><Resend /><Button>b</Button></div>;',
  ]) {
    assert.ok(has(await sizeHits("web", file, code), SHARE), code);
  }
  await expectNone(
    "web",
    file,
    [
      'export const A = () => <div className="fr:flex fr:gap-2"><Button size="small">a</Button><Picker label="b" /></div>;',
      'export const A = () => <div className="fr:flex fr:gap-2"><Button>a</Button><Picker size="base" label="b" /></div>;',
      // A column, a component whose layout isn't in view, a fragment.
      'export const A = () => <div className="fr:flex fr:flex-col fr:gap-2"><Button>a</Button><Picker label="b" /></div>;',
      'export const A = () => <Frame><Button>a</Button><Picker label="b" /></Frame>;',
      'export const A = () => <><Button>a</Button><Picker label="b" /></>;',
    ],
    sizeHits,
  );
  // The gallery lays the sizes side by side on purpose.
  await expectNone(
    "web",
    "frapp/gallery/x.tsx",
    [
      'export const A = () => <div className="fr:flex"><Button>a</Button><Picker label="b" /></div>;',
    ],
    sizeHits,
  );
});

test("new tree: a file excused from one rule keeps the others", async () => {
  // Each excused file keeps every other new-tree rule, the token rules first.
  const RAW = 'export const s = { color: "#0b0a0d" };';
  assert.ok(
    has(await fenceHits("mobile", "frapp/dev/glass-test.tsx", RAW), COLOUR),
    "mobile frapp/dev/glass-test.tsx lost the token rules",
  );
  assert.ok(
    has(
      await fenceHits(
        "mobile",
        "frapp/dev/glass-test.tsx",
        "export const s = { width: space[5], height: space[5] };",
      ),
      PHONE_SIZE_STEP,
    ),
  );
  await expectNone("mobile", "frapp/dev/glass-test.tsx", [
    "export const TOAST_MILLISECONDS = 5000;",
  ]);
});

const SIZE = "size tokens only";
const TYPE = "Set type with the theme's text()";

test("mobile new tree: tokens only", async () => {
  await expectEach("mobile", NEW_MOBILE_FILES, [
    ['export const s = { color: "#0b0a0d" };', COLOUR],
    ['export const s = { backgroundColor: "rgba(0, 0, 0, 0.5)" };', COLOUR],
    // Any string under a colour key is a colour written raw.
    ['export const s = { backgroundColor: "white" };', COLOUR],
    ['export const s = { borderColor: "transparent" };', COLOUR],
    ['export const s = { shadowColor: "black" };', COLOUR],
    ['export const s = { "color": "white" };', COLOUR],
    ['export const s = { ["tintColor"]: "white" };', COLOUR],
    ['export const s = { color: `#${"fff"}` };', COLOUR],
    [
      'export const s = (on: boolean) => ({ backgroundColor: on ? "white" : color.pane });',
      COLOUR,
    ],
    ['export const A = () => <Feather name="hash" color="white" />;', COLOUR],
    ["export const s = { borderRadius: 12 };", SIZE],
    ["export const s = { paddingHorizontal: 16 };", SIZE],
    ["export const s = { marginTop: -4 };", SIZE],
    ["export const s = { fontSize: 15 };", SIZE],
    // However the key is written.
    ['export const s = { "margin": 9 };', SIZE],
    ['export const s = { ["gap"]: 6 };', SIZE],
    // A box's size and place, and tracking.
    ["export const s = { width: 13 };", SIZE],
    ["export const s = { minHeight: 44 };", SIZE],
    ["export const s = { top: 7 };", SIZE],
    ["export const s = { insetInlineStart: 8 };", SIZE],
    ["export const s = { letterSpacing: 0.4 };", SIZE],
    // A number written beside a token is still written.
    ["export const s = { borderRadius: space(3) + 2 };", SIZE],
    ["export const s = { gap: space[2] + 2 };", SIZE],
    ["export const s = { fontSize: 1 * 15 };", SIZE],
    ["export const s = (a: boolean) => ({ padding: a ? 12 : 16 });", SIZE],
    ["export const s = (a: boolean) => ({ height: a ? size.row : 40 });", SIZE],
    // The face carries the weight.
    ['export const s = { fontWeight: "600" };', TYPE],
    ["export const s = { fontWeight: weight.bold };", TYPE],
    ['export const s = { fontFamily: "Figtree_600SemiBold" };', TYPE],
  ]);
  // No file in the new tree is exempt (the values are in @repo/theme/tokens,
  // #6444); legacy keeps its own rules.
  const raw =
    'export const s = { color: "white", borderRadius: 12, width: 13, fontWeight: "600", fontFamily: "Figtree_600SemiBold", gap: space(3) + 2 };';
  assert.notDeepEqual(await uiHits("mobile", "frapp/font-faces.ts", raw), []);
  assert.deepEqual(await uiHits("mobile", MOBILE_FILE, raw), []);
});

// The token API (#6444) is read in every one of these shapes. A rule that
// starts flagging one of them has broken the theme for every screen.
test("mobile new tree: every way of reading a token stays legal", async () => {
  await expectNone("mobile", NEW_MOBILE_FILES[0], [
    "export const s = { padding: space[2] };",
    "export const s = { gap: space[2.5] };",
    "export const s = { height: size.row, minHeight: size.row };",
    "export const s = { borderRadius: radius.pane };",
    'export const s = { ...text("body", "bold") };',
    'export const s = { ...text("body") };',
    'export const s = { ...elevation("float") };',
    "export const s = { borderWidth: StyleSheet.hairlineWidth, borderTopWidth: StyleSheet.hairlineWidth };",
    "export const s = { backgroundColor: color.pane, color: accent.text, borderColor: color.line };",
    // Stage 0's theme: a call.
    "export const s = { margin: space(4), gap: space(1) };",
    "export const s = { ...type.title, fontFamily: font.bold };",
    // Tokens combined, negated or chosen between, with no number written.
    "export const s = (on: boolean) => ({ marginTop: -space[1], padding: on ? space[2] : space[3], height: size.row + space[2] });",
    "export const s = (insets: { bottom: number }) => ({ paddingBottom: tabBarHeight + insets.bottom });",
    // A comparison beside a colour is not a colour.
    'export const s = { backgroundColor: Platform.OS === "android" ? color.glassSolid : color.glass };',
    'export const A = ({ tint }: { tint: string }) => <><Feather name="hash" color={tint} /><BlurView tint="dark" /></>;',
    // Zero is not a size, a percentage is a string, and these keys aren't sizes.
    'export const s = { margin: 0, left: 0, right: 0, width: "100%", flex: 1, opacity: 0.5, zIndex: 2, aspectRatio: 1.5, borderWidth: 1 };',
    // The word is only a colour under a colour key.
    'export const label = "white"; export const o = { tone: "black", title: "Calendar" };',
  ]);
});

// TypeScript's wrappers change a value's type and nothing else. `as const` is
// an everyday idiom in a React Native style object, and a rule that read only
// a bare literal let every value under one through.
test("new tree: a value under a TypeScript wrapper is as written as a bare one", async () => {
  const STYLE = "a style object carries only values the code works out";
  const PAINT = "No raw paint on an SVG";
  const UNREAD = "Lint can't read the classes";
  await expectEach("mobile", NEW_MOBILE_FILES, [
    ["export const s = { padding: 4 as const };", SIZE],
    ["export const s = { gap: 8 satisfies number };", SIZE],
    ["export const s = { borderRadius: 12! };", SIZE],
    ["export const s = { width: 13 as const satisfies number };", SIZE],
    ["export const s = { padding: (4) };", SIZE],
    ["export const s = { padding: (4 as const) };", SIZE],
    ["export const s = { marginTop: -(4 as number) };", SIZE],
    ["export const s = { gap: space[2] + (2 as number) };", SIZE],
    [
      "export const s = (a: boolean) => ({ padding: a ? (12 as const) : space[2] });",
      SIZE,
    ],
    [
      "export const s = (a: boolean) => ({ height: (a ? size.row : 40) as number });",
      SIZE,
    ],
    ['export const s = { backgroundColor: "white" as const };', COLOUR],
    [
      'export const s = { borderColor: "transparent" satisfies string };',
      COLOUR,
    ],
    ['export const s = { color: `#${"fff"}` as const };', COLOUR],
    [
      'export const s = (on: boolean) => ({ color: on ? ("white" as const) : color.text });',
      COLOUR,
    ],
    [
      'export const A = () => <Feather name="hash" color={"white" as const} />;',
      COLOUR,
    ],
    [
      'export const A = () => <Feather name="hash" color={"white" as const satisfies string} />;',
      COLOUR,
    ],
    [
      'export const A = () => <Feather name="hash" color={`white` as const} />;',
      COLOUR,
    ],
    ['export const s = { fontFamily: "Figtree_600SemiBold" as const };', TYPE],
    // A key written as a template, and a number spelt out in one.
    ["export const s = { [`gap`]: 4 };", SIZE],
    ['export const s = { [`tintColor`]: "white" };', COLOUR],
    ["export const s = { width: `${4}` };", SIZE],
  ]);
  await expectEach("web", NEW_WEB_FILES, [
    ["export const A = () => <div style={{ padding: 4 as const }} />;", STYLE],
    [
      'export const A = () => <div style={{ color: "white" as const }} />;',
      STYLE,
    ],
    [
      'export const A = () => <div style={{ display: "none" satisfies string }} />;',
      STYLE,
    ],
    [
      "export const A = () => <div style={{ width: `13px` as const }} />;",
      STYLE,
    ],
    ["export const A = () => <div style={{ top: -(4 as number) }} />;", STYLE],
    ["export const A = () => <div style={{ width: `${13}px` }} />;", STYLE],
    [
      "export const A = ({ on }: { on: boolean }) => <div style={{ margin: on ? (12 as const) : 0 }} />;",
      STYLE,
    ],
    [
      'export const A = () => <svg><path fill={"black" as const} /></svg>;',
      PAINT,
    ],
    [
      'export const A = () => <svg><stop stopColor={"#fff" as const satisfies string} /></svg>;',
      PAINT,
    ],
    ['export const tone = { color: "white" as const };', COLOUR],
    ['export const tone = { [`background`]: "black" };', COLOUR],
    ['export const A = () => <i color={"tomato" as const} />;', COLOUR],
    // A class source by another name is no easier to read under a wrapper.
    [
      'const ROW = "bg-background"; export const A = () => <div className={ROW as string} />;',
      UNREAD,
    ],
    [
      'const ROW: string | undefined = "bg-background"; export const A = () => <div className={ROW!} />;',
      UNREAD,
    ],
  ]);
  // A wrapper on a token read, or on its index or argument, is still a read.
  await expectNone("mobile", NEW_MOBILE_FILES[0], [
    "export const s = { padding: space[2] as number, gap: space(1) satisfies number };",
    "export const s = { height: size.row!, borderRadius: radius.pane as number };",
    'export const s = { ...text("body" as const), ...(elevation("float") as object) };',
    "export const s = { backgroundColor: color.pane as string, color: accent.text! };",
    "export const s = (on: boolean) => ({ padding: (on ? space[2] : space[3]) as number });",
    'export const s = { [`padding`]: space[2], width: "50%" as const, left: 0 as const };',
    "export const s = (pct: number) => ({ width: `${pct}%` as const });",
    'export const A = ({ tint }: { tint: string | undefined }) => <Feather name="hash" color={tint!} />;',
  ]);
  await expectNone("web", NEW_WEB_FILES[0], [
    "export const A = ({ h }: { h: number | undefined }) => <div style={{ height: h!, width: `${h as number}px`, top: 0 as const }} />;",
    'export const A = () => <div style={{ color: "currentColor" as const, outlineColor: "var(--fr-color-line)" satisfies string }} />;',
    'export const A = () => <svg><path fill={"none" as const} stroke={"currentColor" as const} /></svg>;',
    'const ROW_CLASS = "fr:flex fr:bg-pane"; export const A = () => <div className={ROW_CLASS as string} />;',
    "export const A = (props: { className?: string }) => <div className={props.className!} />;",
  ]);
  // Legacy keeps its own rules.
  assert.deepEqual(
    await uiHits(
      "mobile",
      MOBILE_FILE,
      'export const s = { padding: 4 as const, backgroundColor: "white" as const };',
    ),
    [],
  );
  assert.deepEqual(
    await uiHits(
      "web",
      WEB_FILE,
      'export const A = () => <div style={{ padding: 4 as const, color: "white" as const }} />;',
    ),
    [],
  );
});

// A spec draws nothing a member sees. The apps' spec override replaces the
// syntax rules for it, so only web's class check still reads one.
test("new tree: a spec is held to the class check on web, and to no other token rule", async () => {
  assert.deepEqual(
    await fenceHits(
      "web",
      "frapp/zz-ui-rules-probe.spec.tsx",
      'export const A = () => <div className="fr:p-[13px] bg-background" style={{ color: "#fff", padding: 13 }} />;',
    ),
    [
      "better-tailwindcss/no-unknown-classes: Unknown class detected: bg-background",
    ],
  );
  assert.deepEqual(
    await fenceHits(
      "mobile",
      "frapp/zz-ui-rules-probe.spec.tsx",
      'export const s = { color: "#fff", padding: 13, fontWeight: "600" };',
    ),
    [],
  );
});

// CSS in the new tree. The two gates above read JavaScript: dependency-cruiser
// follows no `@import` inside a stylesheet, and the token lint reads no CSS.
// So a second stylesheet with raw values, or one line in `frapp/frapp.css`
// (an `@import` of the legacy theme, an `@config`, an `@source` over legacy
// classes), would get past both, and that file is also what
// `no-unknown-classes` takes its list of known classes from. This is the
// check for it: the new tree has one stylesheet, and that stylesheet only
// sets up the new tree's Tailwind build around its tokens.

const NEW_TREE_SHEET = "apps/web/frapp/frapp.css";
const NEW_TREE_DIRS = [
  "apps/web/frapp",
  "apps/web/app",
  "apps/mobile/frapp",
  "apps/mobile/app",
];
const IN_NEW_TREE =
  /^apps\/(web|mobile)\/(frapp\/|app\/(.*\/)?\(frapp\)\/)|^apps\/mobile\/app\/\((app|auth)\)\//;
/** Where the components both apps draw live: their few `fr:` classes count too. */
const SHARED_COMPONENTS = "packages/ui/src/";
const STYLESHEET = /\.(css|pcss|scss|sass|less)$/;

// `@repo/theme/frapp.css` is the stylesheet generated from the new tree's
// tokens. It arrives with #6444 and is allowed ahead of it, so that change
// does not have to touch this check.
//
// `tailwindcss/preflight.css` is the browser reset. It was added on purpose
// with #6447: the new tree has its own root there, so the current app's
// stylesheet no longer loads for it, and that sheet had been resetting the
// page (margins, a button's own paint, a heading's size) for both. It holds
// no value of the look and names no class.
const SHEET_IMPORTS = [
  "tailwindcss/theme.css",
  "tailwindcss/preflight.css",
  "tailwindcss/utilities.css",
  "@repo/theme/frapp.css",
  // The components both apps draw, generated from looks that hold token names
  // only (`packages/ui`).
  "@repo/ui/ui.css",
];

/** A stylesheet's top-level statements, comments dropped: `{ prelude, block }`. */
function cssStatements(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const statements = [];
  let depth = 0;
  let start = 0;
  let quote = null;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === "\\") i += 1;
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "{") depth += 1;
    else if (ch === "}") depth -= 1;
    if (!quote && depth === 0 && (ch === ";" || ch === "}")) {
      statements.push(text.slice(start, i + 1));
      start = i + 1;
    }
  }
  statements.push(text.slice(start));
  return statements
    .map((statement) => statement.trim())
    .filter(Boolean)
    .map((statement) => {
      const brace = statement.indexOf("{");
      return brace === -1
        ? { prelude: statement.replace(/;$/, "").trim(), block: false }
        : { prelude: statement.slice(0, brace).trim(), block: true };
    });
}

const quoted = (prelude) => /["']([^"']*)["']/.exec(prelude)?.[1];

/** What is wrong with one statement of the new tree's stylesheet, or null. */
function sheetStatementProblem({ prelude, block }) {
  const rule = /^@([\w-]+)/.exec(prelude)?.[1];
  switch (rule) {
    case "layer":
      // The order of the layers, as a statement. A block would hold rules.
      return block ? "a style rule written inside @layer" : null;
    case "import": {
      const target = quoted(prelude);
      return SHEET_IMPORTS.includes(target)
        ? null
        : `an @import of "${target}"`;
    }
    case "source": {
      // Which files Tailwind scans for classes. Scanning legacy would build
      // legacy's classes into the new sheet, and lint would then know them.
      const target = /^@source\s+["']([^"']*)["']$/.exec(prelude)?.[1];
      if (target === undefined) return `"${prelude}", which is not a path`;
      const scanned = `${path.posix.join(path.posix.dirname(NEW_TREE_SHEET), target)}/`;
      return IN_NEW_TREE.test(scanned) || scanned === SHARED_COMPONENTS
        ? null
        : `an @source that leaves the new tree ("${target}")`;
    }
    case "theme":
      // A value written here would be a token web has and the phone doesn't.
      // The tokens have one source, packages/theme/src/tokens.ts (#6444).
      return "an @theme: a token is added to packages/theme/src/tokens.ts, never written in this sheet";
    case "config":
    case "plugin":
      return `@${rule}, which loads a Tailwind config or plugin from outside the new tree`;
    case undefined:
      return `a style rule written by hand ("${prelude}")`;
    default:
      // @utility, @custom-variant, @apply, @media, @font-face and the rest:
      // each can hold a value no token names. Adding one is a decision; add
      // it to this list with the reason.
      return `@${rule}, which this sheet has no use for yet`;
  }
}

/**
 * What breaks the fence in the new tree's CSS, given every stylesheet under
 * the new tree as `{ "repo/relative/path.css": contents }`.
 */
function cssFenceProblems(sheets) {
  const problems = [];
  for (const [file, css] of Object.entries(sheets)) {
    if (file !== NEW_TREE_SHEET) {
      problems.push(
        `${file}: the new tree has one stylesheet, ${NEW_TREE_SHEET}`,
      );
      continue;
    }
    for (const statement of cssStatements(css)) {
      const problem = sheetStatementProblem(statement);
      if (problem) problems.push(`${file}: ${problem}`);
    }
  }
  return problems;
}

/** Every stylesheet under the new tree, on disk. */
function newTreeSheets() {
  const sheets = {};
  const walk = (dir) => {
    for (const entry of readdirSync(path.join(REPO_ROOT, dir), {
      withFileTypes: true,
    })) {
      const file = `${dir}/${entry.name}`;
      if (entry.isDirectory()) {
        if (entry.name !== "node_modules") walk(file);
      } else if (STYLESHEET.test(entry.name) && IN_NEW_TREE.test(file)) {
        sheets[file] = readFileSync(path.join(REPO_ROOT, file), "utf8");
      }
    }
  };
  NEW_TREE_DIRS.forEach(walk);
  return sheets;
}

const SHEET_SETUP =
  "@layer theme, base, components, utilities;\n" +
  '@import "tailwindcss/theme.css" layer(theme) prefix(fr);\n' +
  '@import "tailwindcss/utilities.css" layer(utilities) source(none);\n' +
  '@source "./";\n@source "../app/(frapp)";\n' +
  '@source "../../../packages/ui/src";\n';

test("new tree CSS: one stylesheet, and only its own Tailwind build in it", () => {
  const sheet = (extra) => ({ [NEW_TREE_SHEET]: `${SHEET_SETUP}${extra}` });
  const refused = [
    // A second stylesheet, wherever it sits in the new tree.
    [
      {
        ...sheet(""),
        "apps/web/frapp/shell/shell.css": ".row { color: #fff; }",
      },
      "one stylesheet",
    ],
    [
      {
        ...sheet(""),
        "apps/web/app/(frapp)/x/messages/page.module.css": ".row {}",
      },
      "one stylesheet",
    ],
    [
      { ...sheet(""), "apps/mobile/frapp/shell/shell.css": ".row {}" },
      "one stylesheet",
    ],
    // The legacy theme, by any door.
    [
      sheet('@import "@repo/theme/signet.css";'),
      '@import of "@repo/theme/signet.css"',
    ],
    [
      sheet('@import "../app/globals.css" layer(base);'),
      '@import of "../app/globals.css"',
    ],
    [sheet('@import "tailwindcss";'), '@import of "tailwindcss"'],
    [sheet('@config "../tailwind.config.ts";'), "@config"],
    [sheet('@plugin "tailwindcss-animate";'), "@plugin"],
    // Legacy's classes, scanned into the new sheet.
    [sheet('@source "../components";'), "leaves the new tree"],
    [sheet('@source "../app";'), "leaves the new tree"],
    [sheet('@source "../../../packages/theme/src";'), "leaves the new tree"],
    [sheet('@source inline("bg-red-500");'), "not a path"],
    // A value nobody named, written as CSS.
    [sheet(".row { color: #fff; padding: 13px; }"), "written by hand"],
    [sheet("@layer components { .row { color: #fff; } }"), "inside @layer"],
    [sheet("@utility pad-odd { padding: 13px; }"), "@utility"],
    [
      sheet("@custom-variant dark (&:where(.dark, .dark *));"),
      "@custom-variant",
    ],
    [sheet("@media (min-width: 900px) { .row { color: #fff; } }"), "@media"],
  ];
  for (const [sheets, words] of refused) {
    const problems = cssFenceProblems(sheets);
    assert.ok(
      problems.length === 1 && problems[0].includes(words),
      `expected one problem with "${words}", got: ${JSON.stringify(problems)}`,
    );
  }
  // The sheet as #6444 leaves it loads the tokens; it writes none itself.
  assert.deepEqual(
    cssFenceProblems(sheet('@import "@repo/theme/frapp.css";')),
    [],
  );
  assert.ok(
    cssFenceProblems(sheet("@theme { --color-pane: #141317; }"))[0]?.includes(
      "tokens.ts",
    ),
  );
  // A brace or a semicolon inside a string or a comment is not a statement.
  assert.deepEqual(
    cssFenceProblems(
      sheet('/* @config "x"; .row { } @theme { --font-x: "a;b{c}"; } */'),
    ),
    [],
  );
});

test("new tree CSS: the real tree passes", () => {
  const sheets = newTreeSheets();
  assert.deepEqual(Object.keys(sheets), [NEW_TREE_SHEET]);
  assert.deepEqual(cssFenceProblems(sheets), []);
  // Without this line a class only a shared component uses is never built.
  assert.match(
    sheets[NEW_TREE_SHEET],
    /@source "\.\.\/\.\.\/\.\.\/packages\/ui\/src";/,
  );
});

test("what a phone's AbortSignal lacks is refused wherever the phone app loads it", async () => {
  // `phone-runtime.js`, through each kind of config that carries it (#8708).
  const places = [
    "apps/mobile/frapp/chat/zz-probe.ts",
    "apps/mobile/lib/zz-probe.ts",
    "packages/api-sdk/src/zz-probe.ts",
    "packages/chat-core/src/zz-probe.ts",
    "packages/hooks/src/zz-probe.ts",
  ];
  const refused = [
    "signal?.throwIfAborted()",
    "options.stop.throwIfAborted()",
    "signal?.reason",
    "signal!.reason",
    "ask.signal!.reason",
    "ask.signal?.reason",
    "callerSignal.reason",
    "{ const { reason } = signal!; return reason; }",
  ];
  const legal = ["signal?.aborted", "result.reason", "row.reason"];
  for (const place of places) {
    const [area, name] = place.split("/");
    const eslint = new ESLint({ cwd: path.join(REPO_ROOT, area, name) });
    const hits = async (read) => {
      const [result] = await eslint.lintText(
        `export const f = (signal: any, callerSignal: any, ask: any, options: any, result: any, row: any) => ${read};`,
        { filePath: path.join(REPO_ROOT, place) },
      );
      assert.equal(result.fatalErrorCount, 0, `${read} did not parse`);
      return result.messages.filter((m) => m.ruleId === "phone/abort-signal")
        .length;
    };
    for (const read of refused) {
      assert.equal(await hits(read), 1, `${read} at ${place}`);
    }
    for (const read of legal) {
      assert.equal(await hits(read), 0, `${read} at ${place}`);
    }
  }
});
