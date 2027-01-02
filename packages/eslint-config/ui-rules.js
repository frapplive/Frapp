/**
 * The owner's UI rulings that a syntax tree can check
 * (`.claude/skills/ui-development/rulebook.md`, marked **check** there), plus
 * build-correctness guards for UI code that are not rulings and have no
 * rulebook line (`tailwindBareVar`, `oldThreadCalls`).
 *
 * Each entry is a `no-restricted-syntax` selector. They are exported as arrays,
 * not as a config object, because ESLint replaces a rule's options wholesale
 * when a later config object sets the same rule: an app that already has its
 * own `no-restricted-syntax` entries (mobile's native-module guards) spreads
 * these into that one entry instead of losing one set to the other. For the
 * same reason, never add another config object that sets
 * `no-restricted-syntax` for a glob in an app: it would switch these off for
 * every file it matches. `scripts/ui-rules.test.mjs` fails if that happens.
 *
 * The shared config's eslint-plugin-only-warn downgrades every hit to a
 * warning, and each app's lint runs `--max-warnings 0`, so a hit still fails
 * lint and CI.
 *
 * A site that predates a rule is grandfathered from that rule alone, by a
 * per-file override object built with `webUiSyntaxExcept([...])` in the app's
 * config, naming the issue that removes it. Never put such a file in an
 * `ignores` list: that drops every UI rule for it. The list only shrinks.
 */

/**
 * Colour emoji: Frapp draws glyphs, never emoji, in anything it writes (owner
 * rule 2026-11-05). Members'
 * own emoji are content and never sit in product source. The class is the
 * characters that draw as colour emoji by default, plus the variation selector
 * that turns a text symbol into one, so a plain check mark, an arrow or the
 * copyright sign stays legal. It checks every string and template in a file,
 * wherever it ends up (JSX, a toast, a constant).
 */
const EMOJI = "/[\\p{Emoji_Presentation}\\u{FE0F}]/u";
const NO_EMOJI_MESSAGE =
  "No emoji in anything Frapp draws or writes (owner rule 2026-11-05). Use a glyph from the icon set, or plain words.";

const emoji = [
  { selector: `JSXText[value=${EMOJI}]`, message: NO_EMOJI_MESSAGE },
  { selector: `Literal[value=${EMOJI}]`, message: NO_EMOJI_MESSAGE },
  // `cooked`, not `raw`: an escape such as `\u{1F389}` draws the emoji too.
  {
    selector: `TemplateElement[value.cooked=${EMOJI}]`,
    message: NO_EMOJI_MESSAGE,
  },
];

const NATIVE_DATE_TIME = "/^(date|time|datetime-local|month|week)$/";
const NATIVE_DATE_TIME_MESSAGE =
  "No native date or time input on web (owner rulings 2026-11-12, 11-16, 11-19). Use DateField and TimeField from the kit (@repo/ui/web/date-field, @repo/ui/web/time-field).";

const BROWSER_DIALOG_MESSAGE =
  "No browser confirm/alert/prompt. Use the Dialog from @repo/ui for a destructive step, and keep a form's draft (useUnsavedGuard) instead of asking (owner rulings 2026-11-06, 2026-11-13).";

/**
 * Tailwind 3 wrapped a bare `--var` in an arbitrary value in `var()`; Tailwind
 * 4 doesn't, so `max-h-[--x]` compiles to `max-height: --x`, which the browser
 * drops without a word. That left every web Select with no height cap, running
 * off the window with no scroll (#5724). v4 spells it `max-h-(--x)`, or
 * `max-h-[var(--x)]`. Matches any `-[--` in a string, which is how such a
 * class reads wherever it sits (a className, `cn(...)`, a constant), and the
 * type-hinted form `bg-[color:--x]`, which fails the same way.
 */
const TAILWIND_BARE_VAR = "/-\\[([a-z-]+:)?--/";
const TAILWIND_BARE_VAR_MESSAGE =
  "Tailwind 4 doesn't wrap a bare --variable in [...] in var(), so this class compiles to nothing the browser keeps (#5724). Write it as max-h-(--x) or max-h-[var(--x)].";

/**
 * Web-only rulings, by name, so an app config can grandfather one file from
 * one rule without dropping the others (`webUiSyntaxExcept`).
 */
const webUiRules = {
  emoji,
  tailwindBareVar: [
    {
      selector: `Literal[value=${TAILWIND_BARE_VAR}]`,
      message: TAILWIND_BARE_VAR_MESSAGE,
    },
    {
      selector: `TemplateElement[value.cooked=${TAILWIND_BARE_VAR}]`,
      message: TAILWIND_BARE_VAR_MESSAGE,
    },
  ],
  // Owner, 2026-11-16 and 2026-11-19: "time picker is horrid", no native time
  // input anywhere. The year-less DateField is the 2026-11-12 ruling. `Input`
  // too: the ShadCN wrapper passes `type` straight to the browser.
  nativeDateTime: [
    {
      selector: `JSXOpeningElement[name.name=/^[Ii]nput$/] > JSXAttribute[name.name='type'][value.value=${NATIVE_DATE_TIME}]`,
      message: NATIVE_DATE_TIME_MESSAGE,
    },
    {
      selector: `JSXOpeningElement[name.name=/^[Ii]nput$/] > JSXAttribute[name.name='type'] > JSXExpressionContainer > Literal[value=${NATIVE_DATE_TIME}]`,
      message: NATIVE_DATE_TIME_MESSAGE,
    },
  ],
  // Owner, 2026-11-06: a bare native dropdown is an exposed internal and
  // doesn't feel like part of the UI.
  nativeSelect: [
    {
      selector: "JSXOpeningElement[name.name='select']",
      message:
        "No native <select> (owner ruling 2026-11-06). Use Picker from @repo/ui/web/picker, or a Menu from @repo/ui/web/menu for actions.",
    },
  ],
  // Kept drafts, never an "are you sure" (owner rulings 2026-11-13, #4857). A
  // destructive confirmation is ConfirmDialog's job, never the browser's. A
  // bare `confirm(...)` stays legal: it is the local name callers give
  // useConfirmDialog's function.
  browserDialog: [
    {
      selector:
        "CallExpression[callee.object.name=/^(window|globalThis|self)$/][callee.property.name=/^(confirm|alert|prompt)$/]",
      message: BROWSER_DIALOG_MESSAGE,
    },
    {
      selector:
        "CallExpression[callee.type='Identifier'][callee.name=/^(alert|prompt)$/]",
      message: BROWSER_DIALOG_MESSAGE,
    },
  ],
};

// One component per job (owner, 2026-11-20: "12 different ways of doing
// dropdowns and menus and settings ... every screen you go to is a different
// fucking system"). `spec/ui/design-system/frapp-ui.md` § Menu.
const MORE_MENU_MESSAGE =
  "One action menu (owner ruling 2026-11-20). A row's ⋯ is RowMenu, a header's ⋯ is ActionMenuButton, both from @/components/shared/row-menu, so right-click, hover ⋯ and header ⋯ show the same list.";
webUiRules.moreMenu = [
  {
    selector:
      "JSXOpeningElement[name.name=/^(MoreHorizontal|MoreVertical|Ellipsis|EllipsisVertical)$/]",
    message: MORE_MENU_MESSAGE,
  },
  {
    selector: "ImportDeclaration[source.value='@/components/ui/context-menu']",
    message: MORE_MENU_MESSAGE,
  },
];

// No boxed switch for a page's views (owner, 2026-11-24: "I want to never see
// one of these switcher things ... too intrusive, draw attention"). A page's
// views are plain words beside its title: `ViewLabels` inside `PageViews`.
// The segmented control is only for a short pick inside a form, so it is
// rejected in the page header's two slots. A switch drawn over a list in the
// page body is the same defect, and only review catches that one.
const VIEW_SWITCH_MESSAGE =
  "No boxed switch for a page's views (owner ruling 2026-11-24, which binds the current app; the new tree draws its own View switch, #6445). Draw them as ViewLabels from @/components/shared/view-labels inside PageViews; SegmentedChoice is only for a short pick inside a form.";
webUiRules.viewSwitch = [
  {
    selector:
      "JSXElement[openingElement.name.name=/^(PageActions|PageViews)$/] JSXOpeningElement[name.name=/^(SegmentedChoice|ListLayoutToggle)$/]",
    message: VIEW_SWITCH_MESSAGE,
  },
];

/**
 * Every web UI rule except the named ones, for a grandfathered file.
 *
 * @param {Array<keyof typeof webUiRules>} except
 * @returns {Array<{selector: string, message: string}>}
 */
export function webUiSyntaxExcept(except) {
  return [
    ...Object.entries(webUiRules)
      .filter(([name]) => !except.includes(name))
      .flatMap(([, entries]) => entries),
  ];
}

/** @type {Array<{selector: string, message: string}>} */
export const webUiSyntax = webUiSyntaxExcept([]);

const PHONE_MENU_MESSAGE =
  "One action menu on the phone (owner ruling 2026-11-20): the shared menu, from @repo/ui/phone/menu: MoreMenu for a ⋯, LongPress for a row's long-press, and Picker (@repo/ui/phone/picker) to pick a value. Never the system action sheet or an Alert with a list of choices.";

/** The phone's rulings, by name, as `webUiRules`. */
const mobileUiRules = {
  emoji,
  systemMenu: [
    {
      selector: "ImportSpecifier[imported.name='ActionSheetIOS']",
      message: PHONE_MENU_MESSAGE,
    },
    {
      selector: "ImportDeclaration[source.value=/(^|\\/)action-menu$/]",
      message: PHONE_MENU_MESSAGE,
    },
    // An Alert is a notice or a yes/no confirm: two buttons at most. Three or
    // more is a menu drawn by the system.
    {
      selector:
        "CallExpression[callee.object.name='Alert'][callee.property.name='alert'] > ArrayExpression[elements.length>2]",
      message: PHONE_MENU_MESSAGE,
    },
  ],
};

// Not a ruling: Reanimated deprecated these for Worklets' own names, and new
// screens kept taking them. A gesture's `.runOnJS(true)` is another API.
export const oldThreadCalls = [
  {
    selector:
      ":matches(ImportDeclaration, ExportNamedDeclaration)[source.value=/^react-native-(reanimated|worklets)$/] > :matches(ImportSpecifier[imported.name=/^runOn(JS|UI)$/], ExportSpecifier[local.name=/^runOn(JS|UI)$/])",
    message:
      "runOnJS and runOnUI are deprecated. Call scheduleOnRN or scheduleOnUI from react-native-worklets, with the arguments after the function: scheduleOnRN(onDrop, from, to).",
  },
];
mobileUiRules.oldThreadCalls = oldThreadCalls;

const PHONE_VIEW_SWITCH_MESSAGE =
  "No boxed switch for a screen's views (owner ruling 2026-11-24, which binds the current app; the new tree draws its own View switch, #6445). Pass them to ScreenShell as `views`, or draw ViewLabels from @/components/view-labels; Segmented is only for a short pick inside a form.";
mobileUiRules.viewSwitch = [
  // A screen header's slots: the title row's action, the back row's, the views.
  {
    selector:
      "JSXAttribute[name.name=/^(headerAction|backAction|views)$/] JSXOpeningElement[name.name='Segmented']",
    message: PHONE_VIEW_SWITCH_MESSAGE,
  },
];

/**
 * Every phone UI rule except the named ones.
 *
 * @param {Array<keyof typeof mobileUiRules>} except
 * @returns {Array<{selector: string, message: string}>}
 */
export function mobileUiSyntaxExcept(except) {
  return Object.entries(mobileUiRules)
    .filter(([name]) => !except.includes(name))
    .flatMap(([, entries]) => entries);
}

/**
 * Specs and tests use emoji as members' own content (a reaction, a message
 * body), and quote bare-variable classes as rendered markup or as what a
 * guard rejects, so web checks them with `except: ["emoji",
 * "tailwindBareVar"]` and mobile with `except: ["emoji"]`.
 */
export const TEST_FILES = ["**/*.spec.{ts,tsx}", "**/*.test.{ts,tsx}"];

// The new tree (the UI cutover, epic #6440) draws from its own tokens only. A
// value written where a token belongs is a token nobody named, and the old
// app's look came apart exactly that way. These selectors are the record of
// what is caught; what they can't see, and so is left to review, is in
// `spec/ui/cutover.md` § The fence. `scripts/ui-rules.test.mjs` pins each of
// them. They apply only to the new tree's paths (`NEW_TREE_FILES`); legacy
// keeps its own rules until the flip deletes it.

/**
 * The new tree's paths, the same in both apps. Since the flip (#6460) the
 * phone's route groups `(app)` and `(auth)` hold only new screens (web has
 * neither group); `scripts/ui-fence.cjs` names them the same way.
 */
export const NEW_TREE_FILES = [
  "frapp/**/*.{js,jsx,ts,tsx}",
  "app/**/(frapp)/**/*.{js,jsx,ts,tsx}",
  "app/(app)/**/*.{js,jsx,ts,tsx}",
  "app/(auth)/**/*.{js,jsx,ts,tsx}",
];

const FENCE = "(spec/ui/cutover.md § The fence)";

// A colour written as a value: `#0b0a0d`, `rgb(...)`, `hsl(...)`, `oklch(...)`.
// The hex form must stand alone in its string (or follow `:`, `(`, `,`, and end
// at a space, `;`, `,`, `)` or `]`), so a link's `#messages` anchor is not a
// colour, and a link's own `href` or `to` (`#add`) is never read as one. Nor is
// an SVG reference, `url(#fade)`.
const RAW_COLOUR =
  "/(^|[\\s:(,])(?<!url\\()#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})($|[\\s;,)\\]])|\\b(rgba?|hsla?|oklch|oklab|lab|lch)\\(/";
const RAW_COLOUR_MESSAGE = `The new tree uses its colour tokens only ${FENCE}: a raw colour here is a token nobody named. Use a colour token (a class on web, the theme on the phone), or add the token to packages/theme/src/tokens.ts if the board needs one.`;
const rawColour = [
  {
    selector: `Literal[value=${RAW_COLOUR}]:not(JSXAttribute[name.name=/^(href|to)$/] > Literal)`,
    message: RAW_COLOUR_MESSAGE,
  },
  {
    selector: `TemplateElement[value.cooked=${RAW_COLOUR}]`,
    message: RAW_COLOUR_MESSAGE,
  },
];

/**
 * A property by its key, however the key is written: `gap`, `"gap"`,
 * `["gap"]`, and a template with nothing worked out in it.
 */
const keyed = (keys) => [
  `Property[key.name=${keys}]`,
  `Property[key.value=${keys}]`,
  `Property[key.type='TemplateLiteral'][key.expressions.length=0][key.quasis.0.value.cooked=${keys}]`,
];

// TypeScript's wrappers change a value's type and nothing else, so a value
// under one is as written as it was bare: `4 as const`, `"white" satisfies
// string`, `13!`, `<number>13`. (Parentheses leave no node to see past.)
const TS_WRAPPER =
  ":matches(TSAsExpression, TSSatisfiesExpression, TSNonNullExpression, TSTypeAssertion)";

// Where a value is written, as opposed to read from a token: the value of a
// property itself, or an arm of a conditional or of `&&`, `||`, `??` under
// it. A literal that is the index or argument of a token read (`space[2]`,
// `space(4)`, `text("body")`) sits in none of these, and neither does one in
// a comparison (`Platform.OS === "android" ? a : b`).
const WRITTEN = [
  "Property > .value",
  "ConditionalExpression > .consequent",
  "ConditionalExpression > .alternate",
  "LogicalExpression > .left",
  "LogicalExpression > .right",
];
// A number is also written as an operand of arithmetic (`space[3] + 2`) or
// under a minus sign.
const ARITHMETIC = "BinaryExpression[operator=/^([-+*%]|\\/|\\*\\*)$/]";
const WRITTEN_NUMBER = [
  ...WRITTEN,
  `${ARITHMETIC} > .left`,
  `${ARITHMETIC} > .right`,
  "UnaryExpression[operator='-'] > .argument",
  // `${4}`: a template spells the number out, it doesn't work one out.
  "TemplateLiteral > .expressions",
];
/**
 * In one of `positions`, bare or under TypeScript's wrappers (two deep, for
 * `4 as const satisfies number`). The wrapper itself must sit in the
 * position, so a wrapped argument of a token read (`text("body" as const)`)
 * is still a read.
 */
const written = (positions) => {
  const at = `:matches(${positions.join(", ")})`;
  return `:matches(${[
    ...positions,
    `${TS_WRAPPER}${at} > .expression`,
    `${TS_WRAPPER}${at} > ${TS_WRAPPER} > .expression`,
  ].join(", ")})`;
};
/** `value` in an attribute's braces, bare or under TypeScript's wrappers. */
const braced = (attribute, value) =>
  ["", `${TS_WRAPPER} > `, `${TS_WRAPPER} > ${TS_WRAPPER} > `].map(
    (wrappers) => `${attribute} > JSXExpressionContainer > ${wrappers}${value}`,
  );

// The CSS colour keywords. `transparent` and `currentColor` are not colours
// anyone picked, and stay legal.
const NAMED_COLOUR =
  "/^(aliceblue|antiquewhite|aqua|aquamarine|azure|beige|bisque|black|blanchedalmond|blue|blueviolet|brown|burlywood|cadetblue|chartreuse|chocolate|coral|cornflowerblue|cornsilk|crimson|cyan|darkblue|darkcyan|darkgoldenrod|darkgr[ae]y|darkgreen|darkkhaki|darkmagenta|darkolivegreen|darkorange|darkorchid|darkred|darksalmon|darkseagreen|darkslateblue|darkslategr[ae]y|darkturquoise|darkviolet|deeppink|deepskyblue|dimgr[ae]y|dodgerblue|firebrick|floralwhite|forestgreen|fuchsia|gainsboro|ghostwhite|gold|goldenrod|gr[ae]y|green|greenyellow|honeydew|hotpink|indianred|indigo|ivory|khaki|lavender|lavenderblush|lawngreen|lemonchiffon|lightblue|lightcoral|lightcyan|lightgoldenrodyellow|lightgr[ae]y|lightgreen|lightpink|lightsalmon|lightseagreen|lightskyblue|lightslategr[ae]y|lightsteelblue|lightyellow|lime|limegreen|linen|magenta|maroon|mediumaquamarine|mediumblue|mediumorchid|mediumpurple|mediumseagreen|mediumslateblue|mediumspringgreen|mediumturquoise|mediumvioletred|midnightblue|mintcream|mistyrose|moccasin|navajowhite|navy|oldlace|olive|olivedrab|orange|orangered|orchid|palegoldenrod|palegreen|paleturquoise|palevioletred|papayawhip|peachpuff|peru|pink|plum|powderblue|purple|rebeccapurple|red|rosybrown|royalblue|saddlebrown|salmon|sandybrown|seagreen|seashell|sienna|silver|skyblue|slateblue|slategr[ae]y|snow|springgreen|steelblue|tan|teal|thistle|tomato|turquoise|violet|wheat|white|whitesmoke|yellow|yellowgreen)$/i";

// A number written as a prop: `sideOffset={6}`, `duration={5000}`. On web it
// is an offset or a wait nobody named; on the phone a size or a time. Zero
// is no value, and a prop whose number is a count or a position in a list,
// not a value of the look, stays legal (#6685).
const NUMBER_PROP_LEGAL =
  // numberOfLines, rows, cols, maxLength, count, level: how many, not how
  // big. tabIndex: an order. initialNumToRender, maxToRenderPerBatch,
  // windowSize: a list's batching. onEndReachedThreshold: a share of a
  // screen. index, step, max, min, value, defaultValue: data. strokeWidth,
  // cx, cy, r, rx, ry, x1, y1, x2, y2: a glyph's own drawing, as the icon
  // set's paths are. scrollEventThrottle, delayLongPress, delayPressIn,
  // delayPressOut: how a touch behaves, not how anything looks.
  "/^(strokeWidth|cx|cy|r|rx|ry|x1|y1|x2|y2|scrollEventThrottle|delayLongPress|delayPressIn|delayPressOut|numberOfLines|rows|cols|maxLength|count|level|tabIndex|initialNumToRender|maxToRenderPerBatch|windowSize|onEndReachedThreshold|index|step|min|max|value|defaultValue|aria-[a-z]+)$/";
const NUMBER = "Literal[raw=/^(\\d|\\.\\d)/]:not([raw=/^0+(\\.0*)?$/])";
const NUMBER_PROP_MESSAGE = `No number written as a prop in the new tree ${FENCE}: an offset, a size or a wait nobody named. Read it from a token (float, timing, size in packages/theme/src/tokens.ts), or add one named for its job.`;
const NUMBER_PROP = `JSXAttribute:not([name.name=${NUMBER_PROP_LEGAL}])`;
// A gradient's last stop at full strength is no value anybody picks.
const FULL_STOP =
  "JSXAttribute[name.name='stopOpacity'] > JSXExpressionContainer > Literal[raw='1']";
const numberProp = [
  ...braced(
    NUMBER_PROP,
    `:matches(${NUMBER}, UnaryExpression[operator='-']:has(> ${NUMBER})):not(${FULL_STOP})`,
  ),
  // An arm of a choice that is the prop's own value: `delayMs={src ? 300 :
  // 0}`, `size={big ?? 24}`. Not one deeper in (a style object's, a
  // callback's), which is that value's own rules' business.
  ...[
    "ConditionalExpression > .consequent",
    "ConditionalExpression > .alternate",
    "LogicalExpression > .left",
    "LogicalExpression > .right",
  ].map(
    (arm) =>
      `${NUMBER_PROP} > JSXExpressionContainer > :matches(ConditionalExpression, LogicalExpression) > ${NUMBER}:matches(${arm})`,
  ),
].map((selector) => ({ selector, message: NUMBER_PROP_MESSAGE }));

// A module constant that holds a number and whose name says it is a time or
// a distance: `TOAST_DURATION_MS = 5000`, `WORD_MILLISECONDS = 2400`. By
// name, on purpose: most numeric constants are counts (`FACES_SHOWN = 3`).
// A poll, a timeout, a retry or a refresh is how the app behaves, not how it
// looks, and stays legal (#6685).
const TIME_OR_DISTANCE_NAME =
  "/(_MS|Ms|MILLISECONDS|Milliseconds|DURATION|Duration|DELAY|Delay|_PX|Px|OFFSET|Offset)$/";
const BEHAVIOUR_NAME =
  "/(POLL|Poll|RECHECK|Recheck|TIMEOUT|Timeout|RETRY|Retry|INTERVAL|Interval|HEARTBEAT|Heartbeat|REFRESH|Refresh)/";
const NUMBER_CONSTANT_MESSAGE = `No time or distance written into a constant in the new tree ${FENCE}: it is a wait or an offset nobody named, and the other app keeps its own copy. Read it from a token (timing, float in packages/theme/src/tokens.ts), or add one named for its job.`;
const numberConstant = [
  {
    selector: `:matches(Program, ExportNamedDeclaration) > VariableDeclaration > VariableDeclarator[id.name=${TIME_OR_DISTANCE_NAME}]:not([id.name=${BEHAVIOUR_NAME}]) > :matches(${NUMBER}, BinaryExpression:not(:has(:matches(Identifier, MemberExpression, CallExpression))), UnaryExpression[operator='-']:has(> ${NUMBER}), ${TS_WRAPPER}:has(> ${NUMBER}), ${TS_WRAPPER}[expression.expression.type='Literal'][expression.expression.raw=/^(\\d|\\.\\d)/]).init`,
    message: NUMBER_CONSTANT_MESSAGE,
  },
];

// ---- Web ----------------------------------------------------------------

// Every class in the new tree carries the `fr:` prefix (`prefix(fr)` in
// frapp/frapp.css), so the class patterns below are keyed to it: a route
// literal such as "/members/[id]" is never read as a class.

// An arbitrary value in a utility: `p-[13px]`, `bg-[#111]`, `w-[calc(...)]`,
// and the v4 shorthand `p-(--x)`. A bracketed variant (`data-[state=open]:`)
// selects, it doesn't style, so a bracket followed by `:` is left alone. Then
// the two forms with no `-` before the bracket: an arbitrary property
// (`fr:[color:#111]`, `fr:hover:[padding:13px]`) and an arbitrary or variable
// modifier (`fr:bg-pane/[0.37]`, `fr:bg-pane/(--x)`).
const TAILWIND_ARBITRARY =
  "/-\\[[^\\]]*\\](?!:)|-\\(--[\\w-]+\\)(?!:)|(^|\\s)fr:(\\S+:)?\\[[\\w-]+:[^\\]]*\\](?!:)|(^|\\s)fr:\\S*\\/(\\[[^\\]]*\\]|\\(--[\\w-]+\\))/";
const TAILWIND_ARBITRARY_MESSAGE = `No arbitrary Tailwind value in the new tree ${FENCE}: it is a size or colour nobody named. Use a token's class, or add the token to packages/theme/src/tokens.ts if the board needs it.`;

// A number after `/` on a named value: `fr:bg-pane/50`, `fr:text-text/70`.
// It is an alpha nobody named (or, on a type size, a line height: the type
// tokens carry their own). A fraction is a number over a number (`fr:w-1/2`,
// `fr:aspect-16/9`) and is left alone; the second arm catches a colour token
// whose own name ends in a digit.
const TAILWIND_MODIFIER =
  "/(^|\\s)fr:\\S*[a-z]\\/\\d|(^|\\s)fr:(\\S+:)?(bg|text|border|outline|ring|ring-offset|divide|decoration|accent|caret|fill|stroke|shadow|inset-shadow|inset-ring|drop-shadow|text-shadow|from|via|to|placeholder)-[a-z]\\S*\\/\\d/";
const TAILWIND_MODIFIER_MESSAGE = `No number after "/" on a colour or type class in the new tree ${FENCE}: it is an alpha (or a line height) nobody named. Add the colour to packages/theme/src/tokens.ts at the strength the board draws.`;

// Tailwind takes any bare number for these, whatever the theme defines, so a
// number here skips the token scale: `fr:duration-150`, `fr:delay-75`,
// `fr:z-10`, `fr:opacity-50`. A named step (`fr:duration-micro`, `fr:z-float`,
// `fr:opacity-disabled`) is the token.
const TAILWIND_BARE_NUMBER =
  "/(^|\\s)fr:(\\S+:)?!?-?(duration|delay|z|(backdrop-)?opacity)-\\d/";
const TAILWIND_BARE_NUMBER_MESSAGE = `No bare number for a duration, a delay, a layer or an opacity in the new tree ${FENCE}: use the named step (fr:duration-micro, fr:z-float, fr:opacity-disabled), or add one to packages/theme/src/tokens.ts if the board needs it.`;

// A spacing step used as a glyph's or a target's size (#6685): a box sized
// both ways at a step up to 24 (`fr:size-4.5`, `fr:[&>svg]:size-3.5`, or
// `fr:h-5` with `fr:w-5`), where the symbol sizes (`fr:size-icon-small`,
// `fr:size-icon`, `fr:size-icon-large`) and `fr:size-dot` name the jobs. A
// height of 32 (`fr:h-8`, `fr:min-h-8`) is a small control's, which
// `fr:h-control-small` names. `size-0` and a fraction stay legal, and so
// do a larger tile (`fr:size-16`) and a step for one side only (a
// hairline's length, a bar's width): review's call.
const STEP_TO_24 = "(0\\.5|[1-5](\\.5)?|6)(?![\\d.]|\\/)";
const TAILWIND_SIZE_STEP = `/(^|\\s)fr:(\\S+:)?!?size-${STEP_TO_24}|(^|\\s)fr:(\\S+:)?!?(min-|max-)?h-8(?![\\d.]|\\/)|(^|\\s)fr:h-${STEP_TO_24}.*\\sfr:w-${STEP_TO_24}|(^|\\s)fr:w-${STEP_TO_24}.*\\sfr:h-${STEP_TO_24}/`;
const TAILWIND_SIZE_STEP_MESSAGE = `No spacing step as a glyph's, a target's or a control's size in the new tree ${FENCE}: use the size token for its job (fr:size-icon-small, fr:size-icon, fr:size-dot, fr:h-control-small), or add one to packages/theme/src/tokens.ts.`;

const classPattern = (pattern, message) => [
  { selector: `Literal[value=${pattern}]`, message },
  { selector: `TemplateElement[value.cooked=${pattern}]`, message },
];

// A `style` object is for a value the code works out: a measured height, a
// position that follows a pointer. A string or number written into one is a
// size or colour nobody named, or a keyword a class already says.
const STYLE_VALUE_MESSAGE = `In the new tree a style object carries only values the code works out, such as a measured height ${FENCE}. A value written here is a size or colour nobody named: use a token's class.`;
const STYLE_VALUE_LEGAL =
  "/^(0|currentColor|transparent|var\\(--fr-[\\w-]+\\))$/";
const styleValue = [
  {
    selector: `JSXAttribute[name.name='style'] Literal${written(WRITTEN_NUMBER)}:not([value=0]):not([value=${STYLE_VALUE_LEGAL}])`,
    message: STYLE_VALUE_MESSAGE,
  },
  {
    selector: `JSXAttribute[name.name='style'] TemplateLiteral[expressions.length=0]${written(WRITTEN)}`,
    message: STYLE_VALUE_MESSAGE,
  },
];

// An SVG's paint. `currentColor` takes the text colour its class set, and a
// gradient is referenced by `url(#id)`.
const SVG_PAINT = "/^(fill|stroke|stopColor|floodColor|lightingColor)$/";
const SVG_PAINT_LEGAL =
  "/^(currentColor|none|transparent|inherit|url\\(#[\\w-]+\\)|var\\(--fr-[\\w-]+\\))$/";
const SVG_PAINT_MESSAGE = `No raw paint on an SVG in the new tree ${FENCE}. Use currentColor and set the colour with a text colour token's class, or none.`;
const svgPaint = [
  {
    selector: `JSXAttribute[name.name=${SVG_PAINT}] > Literal:not([value=${SVG_PAINT_LEGAL}])`,
    message: SVG_PAINT_MESSAGE,
  },
  ...braced(
    `JSXAttribute[name.name=${SVG_PAINT}]`,
    `Literal:not([value=${SVG_PAINT_LEGAL}])`,
  ).map((selector) => ({ selector, message: SVG_PAINT_MESSAGE })),
];

// A colour keyword where a colour goes: under a key or a prop that takes one.
// Only there, so the word "white" in a sentence or a variant's name is not a
// colour.
const WEB_COLOUR_KEYS = "/([cC]olor|^fill|^stroke|^background)$/";
const COLOUR_PROP = `JSXAttribute[name.name=/[cC]olor$/]:not([name.name=${SVG_PAINT}])`;
const namedColour = [
  // A style object's values are `styleValue`'s; one message is enough.
  ...keyed(WEB_COLOUR_KEYS).map((property) => ({
    selector: `${property} Literal[value=${NAMED_COLOUR}]${written(WRITTEN)}:not(JSXAttribute[name.name='style'] Literal)`,
    message: RAW_COLOUR_MESSAGE,
  })),
  {
    selector: `${COLOUR_PROP} > Literal[value=${NAMED_COLOUR}]`,
    message: RAW_COLOUR_MESSAGE,
  },
  ...braced(COLOUR_PROP, `Literal[value=${NAMED_COLOUR}]`).map((selector) => ({
    selector,
    message: RAW_COLOUR_MESSAGE,
  })),
];

// `better-tailwindcss/no-unknown-classes` is what rejects a class the new
// sheet doesn't define (`bg-background`, `fr:bg-red-500`), and it reads only
// the strings it is pointed at: a `className`, a `cn()`/`clsx()`/`cva()` call,
// and a constant named as one (`newTreeClassSelectors`). A constant by any
// other name is invisible to it, so in the new tree a class may reach a
// `className` only from somewhere it reads.
const CLASS_NAME = "/^(class|className|\\w+ClassName)$/";
/** What a constant, a helper or an object key that holds classes is called. */
const HOLDS_CLASSES_NAME =
  "^(?:classNames?|classes|styles?|\\w*(?:Class|Classes|ClassName|ClassNames|_CLASS|_CLASSES))$";
const HOLDS_CLASSES = `/${HOLDS_CLASSES_NAME}/`;
const CLASS_CALLEES = "/^(cn|clsx|cx|cva|twMerge|twJoin)$/";
const CLASS_SOURCE_MESSAGE = `Lint can't read the classes this holds, so a class the new sheet doesn't define could ride in ${FENCE}. Name the constant or helper for what it holds (rowClass, ROW_CLASSES), or build the list with cn().`;
const CLASS_VALUE = written([
  "JSXExpressionContainer > .expression",
  "ConditionalExpression > .consequent",
  "ConditionalExpression > .alternate",
  "LogicalExpression[operator!='&&'] > .left",
  "LogicalExpression > .right",
  `CallExpression[callee.name=${CLASS_CALLEES}] > .arguments`,
  "ArrayExpression > .elements",
  "TemplateLiteral > .expressions",
]);
const classSource = [
  `Identifier:not([name=${HOLDS_CLASSES}]):not([name='undefined'])`,
  `MemberExpression:not([object.name=${HOLDS_CLASSES}]):not([property.name=${HOLDS_CLASSES}])`,
  `CallExpression:not([callee.name=${CLASS_CALLEES}]):not([callee.name=${HOLDS_CLASSES}])`,
]
  .map((source) => ({
    selector: `JSXAttribute[name.name=${CLASS_NAME}] ${source}${CLASS_VALUE}`,
    message: CLASS_SOURCE_MESSAGE,
  }))
  .concat({
    // The plugin reads a helper held in a constant, not a declared function.
    selector: `FunctionDeclaration[id.name=${HOLDS_CLASSES}]`,
    message: `Lint can't read the classes a declared function returns ${FENCE}. Write the helper as a constant: const rowClass = (on: boolean) => ...`,
  });

/**
 * `eslint-plugin-better-tailwindcss` selectors for the new tree, added to its
 * defaults (`settings["better-tailwindcss"].selectors.extends`; the shape is
 * the plugin's `SELECTOR_SCHEMA`, 4.11). The defaults already read a
 * `className`, `cn`/`clsx`/`cva` calls and a variable named `className`,
 * `classes` or `styles`; these add a prop named `...ClassName`, and a constant
 * or helper named as `HOLDS_CLASSES` allows, whether it holds a string, a
 * table of them, or a function that returns one. The plugin takes a name
 * pattern only when it matches the whole name.
 */
export const newTreeClassSelectors = [
  {
    kind: "attribute",
    name: "^\\w+ClassName$",
    match: [{ type: "strings" }],
  },
  {
    kind: "variable",
    name: HOLDS_CLASSES_NAME,
    match: [
      { type: "strings" },
      { type: "objectValues" },
      {
        type: "anonymousFunctionReturn",
        match: [{ type: "strings" }, { type: "objectValues" }],
      },
    ],
  },
  // A table of rows by any name, for the keys in it named as classes:
  // `ROWS = [{ label: "Messages", rowClass: "fr:..." }]`.
  {
    kind: "variable",
    name: "^.*$",
    match: [
      {
        type: "objectValues",
        path: `(?:^|\\.|\\])${HOLDS_CLASSES_NAME.slice(1)}`,
      },
    ],
  },
];

// Glass is for chrome only (the sidebar, a bar, a header, the tab bar), and
// one primitive draws it: `packages/ui/src/glass/glass.web.tsx`. A `chrome-glass`
// token named anywhere else, as a class (`fr:bg-chrome-glass`,
// `fr:backdrop-blur-chrome-glass`) or as a variable read
// (`var(--fr-color-chrome-glass)`), is a second recipe waiting to drift, or
// glass on something that is read (Paul, 2026-11-28 and 2026-12-01, #6445).
const GLASS_TOKEN = "/chrome-glass/";
const GLASS_ONLY_MESSAGE = `Only the Glass primitive draws glass in the new tree ${FENCE}: wrap chrome (a sidebar, a bar, a header) in <Glass> from @repo/ui/web/glass. A menu, a popover, a dialog and anything that is read are solid.`;

/**
 * The new tree's web rules, by name, so the one file a rule is about can be
 * excused from that rule alone (`newTreeWebSyntaxExcept`).
 */
const newTreeWebRules = {
  tokens: [
    ...rawColour,
    ...classPattern(TAILWIND_ARBITRARY, TAILWIND_ARBITRARY_MESSAGE),
    ...classPattern(TAILWIND_MODIFIER, TAILWIND_MODIFIER_MESSAGE),
    ...classPattern(TAILWIND_BARE_NUMBER, TAILWIND_BARE_NUMBER_MESSAGE),
    ...styleValue,
    ...svgPaint,
    ...namedColour,
    ...classSource,
  ],
  numberProp,
  numberConstant,
  sizeStep: classPattern(TAILWIND_SIZE_STEP, TAILWIND_SIZE_STEP_MESSAGE),
  glassOnly: classPattern(GLASS_TOKEN, GLASS_ONLY_MESSAGE),
  // The browser's own tooltip: a grey system box after a second's wait, in
  // the system's font, that a keyboard and a touch screen never see (#6721).
  // The new tree's word on hover is HoverWord, and a control's name for a
  // screen reader is its aria-label. A DOM element, or a primitive's part
  // (`Popover.Trigger`), which passes it to the DOM. A component's own
  // `title` is its heading, so `<Button title>` (which forwards its props) is
  // left to review.
  titleTooltip: [
    {
      selector:
        "JSXOpeningElement:matches([name.name=/^[a-z]/], [name.type='JSXMemberExpression']) > JSXAttribute[name.name='title']",
      message:
        "No browser tooltip in the new tree (#6721): a title attribute draws the system's own grey box. Wrap the control in HoverWord from @repo/ui/web/hover-word for a word on hover, and name it with aria-label.",
    },
  ],
  // `scrollIntoView` scrolls every scrollable ancestor, `overflow: hidden`
  // ones included, so a jump near a list's end shifted the whole app frame
  // with nothing to scroll it back (#6450). `scrollWithin` scrolls one list.
  scrollWithin: [
    {
      selector:
        "CallExpression > MemberExpression.callee[property.name='scrollIntoView']",
      message: `Scroll a row with scrollWithin from @repo/ui/web/scroll-within in the new tree ${FENCE}: scrollIntoView also scrolls the window frame and the panes around the list, and the whole app shifts.`,
    },
  ],
  // One symbol per meaning, the same on web and the phone (Paul,
  // 2026-12-14: Appearance drew a palette on web and a pencil on the
  // phone). A screen draws `<Symbol name="appearance" />` from `@repo/ui`,
  // and no new-tree file imports an icon set.
  iconSet: [
    {
      selector: "ImportDeclaration[source.value=/^lucide-react($|\\/)/]",
      message: `Draw a symbol by its meaning in the new tree ${FENCE}: <Symbol name="edit" /> from @repo/ui/web/symbol, never an icon imported here, so web and the phone draw one icon per meaning. A meaning that has no name yet goes into packages/theme/src/symbols.ts first (then npm run symbols:write -w packages/theme).`,
    },
  ],
  // Next asks the web server for a page it hasn't fetched, and after a deploy
  // the answer loads the whole app again on a member's press (#9423).
  pageMove: [
    {
      selector: "ImportDeclaration[source.value='next/link']",
      message: `Link comes from @repo/ui/web/page-move in the new tree ${FENCE}, so a press stays in the app when a new version is out.`,
    },
    {
      selector:
        "ImportDeclaration[source.value='next/navigation'] > ImportSpecifier[imported.name='useRouter']",
      message: `useRouter comes from @repo/ui/web/page-move in the new tree ${FENCE}, so a press stays in the app when a new version is out.`,
    },
    // The shell shows two pages at once and the browser names one of them.
    {
      selector:
        "ImportDeclaration[source.value='next/navigation'] > ImportSpecifier[imported.name=/^(usePathname|useSearchParams)$/]",
      message: `usePathname and useSearchParams come from @repo/ui/web/page-move in the new tree ${FENCE}, so a page at the side reads its own address and not the one in the middle's.`,
    },
  ],
  // The new tree's one action menu. The current app's rule of
  // the same name points at its own RowMenu, which the fence forbids here,
  // so the new tree's config drops that one and takes this in its place.
  moreMenu: [
    {
      selector:
        ":matches(JSXOpeningElement[name.name='Symbol'] > JSXAttribute[name.name='name'], JSXOpeningElement[name.name=/Button$|Link$/] > JSXAttribute[name.name='symbol']) Literal[value='more']",
      message:
        "One action menu. In the new tree a row's or a header's ⋯ is MoreMenu from @repo/ui/web/menu, and right click is ContextMenu from the same file with the same entries, so both always show the same list.",
    },
  ],
};

/**
 * The new tree's web rules minus the named ones (`"tokens"`, `"numberProp"`,
 * `"numberConstant"`, `"sizeStep"`, `"glassOnly"`, `"moreMenu"`,
 * `"titleTooltip"`, `"scrollWithin"`, `"iconSet"`, `"pageMove"`).
 * A config object for one file replaces the rule's whole option list, so it
 * spreads this after the app's own UI rules, as the new tree's object does.
 *
 * @param {(keyof typeof newTreeWebRules)[]} except
 */
export function newTreeWebSyntaxExcept(except) {
  return Object.entries(newTreeWebRules)
    .filter(([name]) => !except.includes(name))
    .flatMap(([, entries]) => entries);
}

/** The new tree's web rules, added to the app's UI rules for `NEW_TREE_FILES`. */
export const newTreeWebSyntax = newTreeWebSyntaxExcept([]);

/**
 * The Glass primitive: the one file in the web app's new tree that may name
 * the `chrome-glass` tokens. Relative to `packages/ui`.
 */
export const GLASS_PRIMITIVE_FILES = ["src/glass/glass.web.tsx"];

// ---- Phone --------------------------------------------------------------

// On the phone a style's size is a number, so a number written for a radius,
// a space, a box's size or place, or a type size is the same unnamed value.
// Zero is not a size, and a percentage is a string. `flex`, `opacity`,
// `zIndex`, `aspectRatio` and border widths are not on the list.
const PHONE_SIZE_KEYS =
  "/^(borderRadius|border(Top|Bottom|Start|End)(Left|Right|Start|End)Radius|(margin|padding)(Top|Bottom|Left|Right|Horizontal|Vertical|Start|End|Block|Inline|BlockStart|BlockEnd|InlineStart|InlineEnd)?|gap|rowGap|columnGap|width|height|minWidth|minHeight|maxWidth|maxHeight|top|right|bottom|left|start|end|inset|inset(Block|Inline)(Start|End)?|fontSize|lineHeight|letterSpacing)$/";
const PHONE_SIZE_MESSAGE = `The new tree uses its size tokens only ${FENCE}: a number written for a radius, a space, a size, a position or a type size is a value nobody named. Read it from the new tree's theme, or add the token to packages/theme/src/tokens.ts if the board needs it.`;

// A colour is read from the theme (`color.pane`, `accent.text`), so any
// string under a colour key is one written raw: "white", "transparent", or a
// template that builds a hex.
const PHONE_COLOUR_KEYS = "/[cC]olor$/";

const PHONE_TYPE_MESSAGE = `Set type with the theme's text() in the new tree ${FENCE}: it picks the face that carries the weight. Android ignores fontWeight for a static face, and a family written here is a face nobody named.`;

// A spacing step read as a box's size, the phone's side of web's `sizeStep`
// (#6685): a box given a step both ways (`width: space[5], height:
// space[5]`, web's `fr:size-5`) at a step up to 24 is a glyph, a target or
// a dot, and each has a size token for its job (`size.icon`, `size.dot`); a
// height of `space[8]` (32) is a small control's. A larger tile, and a step
// for one side only (a skeleton bar's height, a hairline's length), are
// still review's call, as on web.
const PHONE_SPACE_READ = "MemberExpression[object.name='space']";
const PHONE_SPACE_TO_24 = `${PHONE_SPACE_READ}[property.value<=6]`;
const PHONE_BOX_SIDE = "Property[key.name=/^(width|height)$/]";
const PHONE_SIZE_STEP_MESSAGE = `No spacing step as a size in the new tree ${FENCE}: space is for padding, margins and gaps. Read the size token for the job (size.iconSmall, size.icon, size.dot, size.controlSmall), or add one to packages/theme/src/tokens.ts.`;

/** The new tree's phone rules, by name, as `newTreeWebRules`. */
/**
 * Frapp's own dialog, never the phone's system alert (Paul, 2026-12-14,
 * #7947). Binds the new tree and `lib/`, which both trees share;
 * `lib/ask.ts` is the one place that may still call it, as the fallback
 * where no dialog host is mounted.
 */
const SYSTEM_ALERT_MESSAGE =
  "Ask in Frapp's own dialog, never the phone's system alert (owner ruling 2026-12-14, #7947): appAlert or ask from @/lib/ask take what Alert.alert takes.";
export const systemAlert = [
  {
    selector:
      "CallExpression[callee.object.name='Alert'][callee.property.name=/^(alert|prompt)$/]",
    message: SYSTEM_ALERT_MESSAGE,
  },
];

/**
 * The phone's sized controls (`packages/ui/src/control-size`): each
 * is `large` (44) unless its `size` says `small` (32).
 */
const PHONE_SIZED_CONTROLS = {
  ...Object.fromEntries(
    [
      "Button",
      "NewButton",
      "IconButton",
      "MoreMenu",
      "Picker",
      "PickerPill",
      "DateField",
      "TimeField",
      "SearchField",
      "TextField",
      "Choice",
    ].map((name) => [name, "large"]),
  ),
  // The kit's own wrappers of a control. A `LinkButton` is words in a line
  // of text, with no control's height, so it is not one.
  CopyButton: "small",
  CopyWordsButton: "small",
  // Always 32: the box typed in at a row's end, and a chip that is pressed
  // or taken away. A chip that only states a fact (26) is not a control.
  NumberField: "small",
  Chip: { size: "small", onlyWith: ["onPress", "onRemove"] },
};

/**
 * Web's sized controls and the size each draws with none written, on the
 * desktop scale (`frapp-ui.md` § Edges and heights).
 */
const WEB_SIZED_CONTROLS = {
  Button: "base",
  ButtonLink: "base",
  IconButton: "base",
  IconLink: "base",
  MoreMenu: "base",
  Picker: "small",
  PickerPill: "small",
  DateField: "small",
  TimeField: "small",
  NumberField: "small",
  Choice: "small",
  TextField: "large",
  SearchField: "large",
  NewButton: "base",
  // The kit's own wrappers of a control.
  CopyButton: "small",
  CopyWordsButton: "small",
  DialogCancel: "base",
};

const CONTROLS_SHARE_A_SIZE_MESSAGE =
  'Controls side by side share one height (Paul, 2026-12-19, #8315: four shapes of button and dropdown on one screen, "none of which match"). Give each control in the row the same `size`.';

/** An element's attribute of this name, as written on it. */
function attributeOf(element, name) {
  return element.openingElement.attributes.find(
    (entry) => entry.type === "JSXAttribute" && entry.name.name === name,
  );
}

/** The name an element is written with, or `null` for `<a.b>`. */
function elementName(element) {
  const { name } = element.openingElement;
  return name.type === "JSXIdentifier" ? name.name : null;
}

/** What a component declared in this file returns, for each `return` of its own. */
function returnedElements(declaration) {
  const found = [];
  const visit = (node) => {
    if (!node || typeof node.type !== "string") return;
    if (/Function/.test(node.type)) return;
    if (node.type === "ReturnStatement") {
      found.push(node.argument);
      return;
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === "parent") continue;
      for (const child of Array.isArray(value) ? value : [value]) visit(child);
    }
  };
  visit(declaration.body);
  return found;
}

/**
 * A control's size: its written `size`, or the one it draws with none.
 * `null` when it can't be told (an expression) or it isn't a control here.
 *
 * A component declared in the same file that returns one sized control is
 * that control (#8731), one level down; a shared one is listed by name.
 */
function controlSize(element, controls, declared) {
  const name = elementName(element);
  if (name === null) return null;
  if (!Object.hasOwn(controls, name)) {
    const returned = declared?.get(name);
    if (!returned || returned.length !== 1) return null;
    const [root] = returned;
    return root?.type === "JSXElement" ? controlSize(root, controls) : null;
  }
  const { size: fallback, onlyWith = null } =
    typeof controls[name] === "string"
      ? { size: controls[name] }
      : controls[name];
  if (onlyWith && !onlyWith.some((prop) => attributeOf(element, prop))) {
    return null;
  }
  const written = attributeOf(element, "size");
  if (!written) return fallback;
  return written.value?.type === "Literal" ? written.value.value : null;
}

/** The words of a web element's `className`: a literal, or the literals handed to `cn(...)`. */
function classWords(node) {
  if (node.type !== "JSXElement") return [];
  const value = node.openingElement.attributes.find(
    (entry) => entry.type === "JSXAttribute" && entry.name.name === "className",
  )?.value;
  if (value?.type === "Literal" && typeof value.value === "string") {
    return [value.value];
  }
  const call =
    value?.type === "JSXExpressionContainer" ? value.expression : null;
  if (call?.type !== "CallExpression") return [];
  return call.arguments
    .filter((arg) => arg.type === "Literal" && typeof arg.value === "string")
    .map((arg) => arg.value);
}

/**
 * Whether a web parent lays its children in a row: an element of the page
 * (a `div`, a `span`) whose class is a flex row. A column, a grid, a
 * component whose own layout isn't in view, and a fragment are left alone.
 */
function laysARow(node) {
  if (node.type !== "JSXElement") return false;
  const name = node.openingElement.name;
  if (name.type !== "JSXIdentifier" || !/^[a-z]/.test(name.name)) return false;
  const words = classWords(node).join(" ");
  return (
    /(^|\s)fr:(inline-)?flex(\s|$)/.test(words) &&
    !/(^|\s)fr:flex-col(\s|$)/.test(words)
  );
}

/**
 * `frapp/controls-share-a-size`: two sized controls under one parent at two
 * sizes. Its option maps each control's name to the size it draws with none
 * written, or to that size and the props that make it a control (`onlyWith`).
 * A `size` written as an expression is left to the review checklist.
 */
const controlsShareASizeRule = {
  meta: {
    type: "problem",
    docs: { description: "Controls side by side share one height (#8315)." },
    schema: [
      {
        type: "object",
        properties: {
          controls: {
            type: "object",
            additionalProperties: {
              anyOf: [
                { type: "string" },
                {
                  type: "object",
                  properties: {
                    size: { type: "string" },
                    onlyWith: { type: "array", items: { type: "string" } },
                  },
                  required: ["size"],
                  additionalProperties: false,
                },
              ],
            },
          },
          rowsOnly: { type: "boolean" },
        },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const { controls = PHONE_SIZED_CONTROLS, rowsOnly = false } =
      context.options[0] ?? {};
    /** What each function component at the top of the file returns. */
    const declared = new Map();
    for (const statement of context.sourceCode.ast.body) {
      const declaration =
        statement.type === "ExportNamedDeclaration"
          ? statement.declaration
          : statement;
      if (declaration?.type === "FunctionDeclaration") {
        declared.set(declaration.id.name, returnedElements(declaration));
      }
    }
    const check = (node) => {
      if (rowsOnly && !laysARow(node)) return;
      const sized = node.children
        .filter((child) => child.type === "JSXElement")
        .map((element) => ({
          element,
          size: controlSize(element, controls, declared),
        }))
        .filter((entry) => entry.size !== null);
      if (new Set(sized.map((entry) => entry.size)).size < 2) return;
      const first = sized[0].size;
      for (const entry of sized) {
        if (entry.size !== first) {
          context.report({
            node: entry.element.openingElement,
            message: CONTROLS_SHARE_A_SIZE_MESSAGE,
          });
        }
      }
    };
    return { JSXElement: check, JSXFragment: check };
  },
};

/** Frapp's own lint rules, as an ESLint plugin. */
const frappPlugin = {
  meta: { name: "frapp" },
  rules: { "controls-share-a-size": controlsShareASizeRule },
};

/** The phone's new tree: controls side by side share one height (#8315). */
export const controlsShareASizeConfig = {
  files: NEW_TREE_FILES,
  ignores: TEST_FILES,
  plugins: { frapp: frappPlugin },
  rules: {
    "frapp/controls-share-a-size": [
      "error",
      { controls: PHONE_SIZED_CONTROLS },
    ],
  },
};

/**
 * Web's new tree: the same rule, by web's own defaults (#8315), read only
 * where a class says the controls sit in a row. The gallery lays the sizes
 * side by side on purpose, to show them.
 */
export const webControlsShareASizeConfig = {
  files: NEW_TREE_FILES,
  ignores: [...TEST_FILES, "frapp/gallery/**"],
  plugins: { frapp: frappPlugin },
  rules: {
    "frapp/controls-share-a-size": [
      "error",
      { controls: WEB_SIZED_CONTROLS, rowsOnly: true },
    ],
  },
};

const newTreeMobileRules = {
  systemAlert,
  numberProp,
  numberConstant,
  // One symbol per meaning, the same as web's (see `newTreeWebRules`):
  // `<Symbol name="appearance" />` from `@repo/ui`, never an icon set.
  iconSet: [
    {
      selector:
        "ImportDeclaration[source.value=/^(lucide-react-native|@expo\\/vector-icons|react-native-vector-icons)($|\\/)/]",
      message: `Draw a symbol by its meaning in the new tree ${FENCE}: <Symbol name="edit" /> from @repo/ui/phone/symbol, never an icon set imported here, so the phone and web draw one icon per meaning. A meaning that has no name yet goes into packages/theme/src/symbols.ts first (then npm run symbols:write -w packages/theme).`,
    },
  ],
  sizeStep: [
    `${PHONE_BOX_SIDE}:has(> ${PHONE_SPACE_TO_24}) ~ ${PHONE_BOX_SIDE} > ${PHONE_SPACE_TO_24}.value`,
    `Property[key.name=/^(height|minHeight|maxHeight)$/] > ${PHONE_SPACE_READ}.value[property.value=8]`,
  ].map((selector) => ({ selector, message: PHONE_SIZE_STEP_MESSAGE })),
};

/**
 * The new tree's phone rules minus the named ones (`"numberProp"`,
 * `"numberConstant"`, `"sizeStep"`, `"iconSet"`), for a grandfathered file.
 * The token rules (`newTreeMobileSyntax`'s first part) are never excused.
 *
 * @param {(keyof typeof newTreeMobileRules)[]} except
 */
export function newTreeMobileSyntaxExcept(except) {
  return [
    ...newTreeMobileTokens,
    ...Object.entries(newTreeMobileRules)
      .filter(([name]) => !except.includes(name))
      .flatMap(([, entries]) => entries),
  ];
}

const newTreeMobileTokens = [
  ...rawColour,
  ...keyed(PHONE_SIZE_KEYS).map((property) => ({
    selector: `${property} Literal[value>0]${written(WRITTEN_NUMBER)}`,
    message: PHONE_SIZE_MESSAGE,
  })),
  ...keyed(PHONE_COLOUR_KEYS).flatMap((property) => [
    {
      selector: `${property} Literal[raw!='null']${written(WRITTEN)}`,
      message: RAW_COLOUR_MESSAGE,
    },
    {
      selector: `${property} TemplateLiteral${written(WRITTEN)}`,
      message: RAW_COLOUR_MESSAGE,
    },
  ]),
  {
    selector: `JSXAttribute[name.name=${PHONE_COLOUR_KEYS}] > Literal`,
    message: RAW_COLOUR_MESSAGE,
  },
  ...braced(
    `JSXAttribute[name.name=${PHONE_COLOUR_KEYS}]`,
    ":matches(Literal, TemplateLiteral)",
  ).map((selector) => ({ selector, message: RAW_COLOUR_MESSAGE })),
  ...keyed("'fontWeight'").map((property) => ({
    selector: property,
    message: PHONE_TYPE_MESSAGE,
  })),
  ...keyed("'fontFamily'").flatMap((property) => [
    {
      selector: `${property} Literal${written(WRITTEN)}`,
      message: PHONE_TYPE_MESSAGE,
    },
    {
      selector: `${property} TemplateLiteral${written(WRITTEN)}`,
      message: PHONE_TYPE_MESSAGE,
    },
  ]),
];

/** The new tree's phone rules, added to the app's UI rules for `NEW_TREE_FILES`. */
export const newTreeMobileSyntax = newTreeMobileSyntaxExcept([]);
