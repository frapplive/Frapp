/**
 * The owner's UI rulings that a syntax tree can check
 * (`.claude/skills/ui-development/rulebook.md`, marked **lint** there), plus
 * build-correctness guards for UI code that are not rulings and have no
 * rulebook line (`tailwindBareVar`).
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
 * rule 2026-11-05, `spec/ui/design-system/principles.md` house rules). Members'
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
  "No native date or time input on web (owner rulings 2026-11-12, 11-16, 11-19). Use DateField from @/components/ui/date-field or TimeField from @/components/ui/time-field.";

const BROWSER_DIALOG_MESSAGE =
  "No browser confirm/alert/prompt. Use useConfirmDialog from @/components/shared/confirm-dialog for a destructive step, and keep a form's draft instead of asking (owner rulings 2026-11-06, 2026-11-13).";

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
    { selector: `Literal[value=${TAILWIND_BARE_VAR}]`, message: TAILWIND_BARE_VAR_MESSAGE },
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
        "No native <select> (owner ruling 2026-11-06). Use Select from @/components/ui/select, or a DropdownMenu for actions.",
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
// fucking system"). Rulebook § 9 and `spec/ui/design-system/components.md`.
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
  "No boxed switch for a page's views (owner ruling 2026-11-24). Draw them as ViewLabels from @/components/shared/view-labels inside PageViews; SegmentedChoice is only for a short pick inside a form.";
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
  "One action menu on the phone (owner ruling 2026-11-20): the glass menu, from components/item-actions-menu: openItemMenu from any press (a ⋯, a value row, a question), useItemMenu for a row's long-press, and OptionSheet to pick a value. Never the system action sheet or an Alert with a list of choices.";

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

const PHONE_VIEW_SWITCH_MESSAGE =
  "No boxed switch for a screen's views (owner ruling 2026-11-24). Pass them to ScreenShell as `views`, or draw ViewLabels from @/components/view-labels; Segmented is only for a short pick inside a form.";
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

// The new tree (the UI cutover, epic #6440; spec/ui/cutover.md
// § The fence) draws from its own tokens only. A raw colour or an arbitrary
// Tailwind value there is a token nobody named, and the old app's look came
// apart exactly that way. These apply only to the new tree's paths
// (`NEW_TREE_FILES`); legacy keeps its own rules until the flip deletes it.

/** The new tree's paths, the same in both apps. */
export const NEW_TREE_FILES = [
  "frapp/**/*.{js,jsx,ts,tsx}",
  "app/**/(frapp)/**/*.{js,jsx,ts,tsx}",
];

// A colour written as a value: `#0b0a0d`, `rgb(...)`, `hsl(...)`, `oklch(...)`.
// The hex form must stand alone in its string (or follow `:`, `(`, `,`), so a
// link's `#messages` anchor is not a colour, and a link's own `href` or `to`
// (`#add`) is never read as one.
const RAW_COLOUR =
  "/(^|[\\s:(,])#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})($|[\\s;,)])|\\b(rgba?|hsla?|oklch|oklab|lab|lch)\\(/";
const RAW_COLOUR_MESSAGE =
  "The new tree uses its colour tokens only (spec/ui/cutover.md § The fence): a raw colour here is a token nobody named. Use a colour from frapp/frapp.css on web or the new tree's theme on the phone, or add the token there if the board needs one.";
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

// An arbitrary value in a utility: `p-[13px]`, `bg-[#111]`, `w-[calc(...)]`,
// and the v4 shorthand `p-(--x)`. A bracketed variant (`data-[state=open]:`)
// selects, it doesn't style, so a bracket followed by `:` is left alone.
const TAILWIND_ARBITRARY = "/-\\[[^\\]]*\\](?!:)|-\\(--[\\w-]+\\)(?!:)/";
const TAILWIND_ARBITRARY_MESSAGE =
  "No arbitrary Tailwind value in the new tree (spec/ui/cutover.md § The fence): it is a size or colour nobody named. Use a token from frapp/frapp.css, or add one there if the board needs it.";

/** The new tree's web rules, added to the app's UI rules for `NEW_TREE_FILES`. */
export const newTreeWebSyntax = [
  ...rawColour,
  {
    selector: `Literal[value=${TAILWIND_ARBITRARY}]`,
    message: TAILWIND_ARBITRARY_MESSAGE,
  },
  {
    selector: `TemplateElement[value.cooked=${TAILWIND_ARBITRARY}]`,
    message: TAILWIND_ARBITRARY_MESSAGE,
  },
];

// On the phone a style's size is a number, so a bare number for a radius, a
// space or a type size is the same unnamed value. Zero is not a size.
const PHONE_SIZE_KEYS =
  "/^(borderRadius|border(Top|Bottom)(Left|Right|Start|End)Radius|(margin|padding)(Top|Bottom|Left|Right|Horizontal|Vertical|Start|End)?|gap|rowGap|columnGap|fontSize|lineHeight)$/";
const PHONE_SIZE_MESSAGE =
  "The new tree uses its size tokens only (spec/ui/cutover.md § The fence): a bare number for a radius, a space or a type size is a value nobody named. Use the new tree's theme, or add the token there if the board needs it.";

/** The new tree's phone rules, added to the app's UI rules for `NEW_TREE_FILES`. */
export const newTreeMobileSyntax = [
  ...rawColour,
  {
    selector: `Property[key.name=${PHONE_SIZE_KEYS}] > Literal.value[value>0]`,
    message: PHONE_SIZE_MESSAGE,
  },
  {
    selector: `Property[key.name=${PHONE_SIZE_KEYS}] > UnaryExpression.value[operator='-']`,
    message: PHONE_SIZE_MESSAGE,
  },
];
