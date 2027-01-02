import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { isQuietName, isQuietWording } from "../src/quiet-features";
import { asWord } from "../src/row";
import { sourceFiles } from "./press-names";

/**
 * Every sheet, toast and copy an app can record, with the wording its name
 * stands for, read out of the code, and which of them nobody decided about:
 * a row of a quiet feature (`src/quiet-features.ts`) never says who, so its
 * names, and its screens', have to be known. Each app's
 * `quiet-name-coverage.spec.ts` runs this.
 */
export type RecordedName = {
  /** Path from the scanned root. */
  file: string;
  /** The expression the name comes from, as written, on one line. */
  expression: string;
  /** Every fixed wording it can be; none when it is worked out as it runs. */
  names: string[];
};

/** A sheet by its element's name, whichever kit draws it, and what copies. */
const SHEET = /(?:Sheet|Dialog|Popover|Copy\w*Button)$/;
/** The props a sheet or a copy is recorded by, first to last. */
const SHEET_NAMES = ["track", "title", "label"];
/** Calls that put up a toast, or name the ones to come: this argument names it. */
const TOASTS: Readonly<Record<string, number>> = {
  toast: 0,
  errorToast: 0,
  tellAs: 0,
  tellNoticeAs: 0,
  useFailureToast: 1,
  useFailureLine: 2,
};
/** Calls that word a failure: this argument says what failed, the rest is the reason. */
const FAILURES: Readonly<Record<string, number>> = {
  toastLine: 0,
  errorCopy: 1,
  failureLine: 1,
  interestFormErrorCopy: 1,
};
/** What a quiet feature's file, expression or wording is likely to hold. */
const TELLING =
  /bid|ballot|report|block|declin|excuse|rush|recruit|pnm|interest|prospect|candidate|moderation|signup|school|withdraw-page|council.form/i;

/**
 * Every other page of either app, and what an address opens on one. A new one
 * goes here, or with the quiet features, before it is recorded.
 */
const OPEN_SCREENS: ReadonlySet<string> = new Set(
  `access account album appearance arrange-channels ask ask-threads asks
  attend backwork backwork-upload backwork-upload-file billing calendar channel channel-create channel-details
  channel-links channel-pinned channel-search chapter chapter-chat
  chapter-council-event chapter-intelligence chapter-profile chapter-settings
  chapters chat chat-file check-in class code confirm connect council council-chapter
  council-chapters council-check-in council-event council-event-chapter
  council-event-new council-events council-review day department
  desktop-sign-in devices
  directory document documents duplicate edit edit-profile entry event event-code
  event-edit event-new events extension field file focus folder form found from
  full gallery glass-test group groups hours id in-space index intelligence item
  join
  kind linked-apps list logs meeting meetings member member-points members
  message message-request messages
  minutes minutes-new minutes-part missing module needs-you new new-message notes
  notifications number office open other-chapter other-chapters other-person others page pane
  panel part photo photo-album photos points question
  points-and-hours posting profile reports request resource-access resource-file
  resource-upload resources responses review role roles search season section
  semester service-entry service-review setting settings settings-page setup sign-in sort
  start-council suggestion suggestions tab task task-edit task-new tasks terms
  thread tier tool transcript type upload view vote welcome whats-new who
  whose`.split(/\s+/),
);

const PACKAGES = join(dirname(fileURLToPath(import.meta.url)), "../..");

type File = {
  path: string;
  source: ts.SourceFile;
  /** Its constants and functions, by name. */
  own: Map<string, ts.Node>;
  /** Names it imports or passes on: from which file, under which name there. */
  links: Map<string, { from: string; name: string }>;
  /** Files it passes on whole. */
  whole: string[];
};
type Known = { node: ts.Node; in: File };

const files = new Map<string, File>();

function read(path: string): File {
  const known = files.get(path);
  if (known) return known;
  const source = ts.createSourceFile(
    path,
    readFileSync(path, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const file: File = {
    path,
    source,
    own: new Map(),
    links: new Map(),
    whole: [],
  };
  const visit = (node: ts.Node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer
    ) {
      file.own.set(node.name.text, node.initializer);
    }
    if (ts.isFunctionDeclaration(node) && node.name) {
      file.own.set(node.name.text, node);
    }
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      const from = node.moduleSpecifier.text;
      const names = ts.isImportDeclaration(node)
        ? node.importClause?.namedBindings
        : node.exportClause;
      if (ts.isExportDeclaration(node) && !names) file.whole.push(from);
      if (names && (ts.isNamedImports(names) || ts.isNamedExports(names))) {
        for (const each of names.elements) {
          const name = (each.propertyName ?? each.name).text;
          file.links.set(each.name.text, { from, name });
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  files.set(path, file);
  return file;
}

/** The source file an import names: the app's own, or a workspace package's. */
function sourceOf(from: string, by: string, root: string): File | null {
  const [, name, inside = "index"] =
    /^@repo\/([^/]+)(?:\/(.+))?$/.exec(from) ?? [];
  const base = name
    ? join(PACKAGES, name, "src", inside)
    : from.startsWith("@/")
      ? join(root, from.slice(2))
      : from.startsWith(".")
        ? join(dirname(by), from.replace(/\.js$/, ""))
        : null;
  const path =
    base &&
    [".ts", ".tsx", "/index.ts"].map((end) => base + end).find(existsSync);
  return path ? read(path) : null;
}

/** What a name stands for, followed through imports and barrels. */
function named(name: string, file: File, root: string): Known | null {
  const own = file.own.get(name);
  if (own) return { node: own, in: file };
  const link = file.links.get(name);
  const next = link && sourceOf(link.from, file.path, root);
  if (next) return named(link.name, next, root);
  for (const from of file.whole) {
    const passed = sourceOf(from, file.path, root);
    const found = passed && named(name, passed, root);
    if (found) return found;
  }
  return null;
}

const calledAs = (node: ts.CallExpression) =>
  node.expression.getText().split(".").at(-1)!;

/** Everything in the file a parameter is given: an argument, or a prop. */
function given(name: ts.Identifier, file: File): ts.Expression[] {
  let at: ts.Node | undefined = name.parent;
  while (at) {
    const held = at;
    if (ts.isFunctionLike(held)) {
      const index = held.parameters.findIndex((each) =>
        ts.isIdentifier(each.name)
          ? each.name.text === name.text
          : each.name.elements.some(
              (one) =>
                ts.isBindingElement(one) && one.name.getText() === name.text,
            ),
      );
      const called = [...file.own].find(
        ([, node]) =>
          node === held ||
          // `useCallback(…)`, `memo(…)`.
          (ts.isCallExpression(node) && node.arguments.some((a) => a === held)),
      )?.[0];
      if (index >= 0 && called) {
        const whole = ts.isIdentifier(held.parameters[index]!.name);
        return passedTo(called, whole ? index : name.text, file);
      }
    }
    at = at.parent;
  }
  return [];
}

/** What the file gives `called`, at an argument's place or as a prop. */
function passedTo(
  called: string,
  where: number | string,
  file: File,
): ts.Expression[] {
  const found: ts.Expression[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && node.expression.getText() === called) {
      const each = typeof where === "number" && node.arguments[where];
      if (each) found.push(each);
    }
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      node.tagName.getText() === called &&
      typeof where === "string"
    ) {
      found.push(...propOf(node, [where]));
    }
    ts.forEachChild(node, visit);
  };
  visit(file.source);
  return found;
}

/** The first of these props an element is given. */
function propOf(
  node: ts.JsxOpeningElement | ts.JsxSelfClosingElement,
  names: readonly string[],
): ts.Expression[] {
  const props = node.attributes.properties.filter(ts.isJsxAttribute);
  const value = names
    .map((name) => props.find((each) => each.name.getText() === name))
    .find(Boolean)?.initializer;
  if (value && ts.isStringLiteral(value)) return [value];
  return value && ts.isJsxExpression(value) && value.expression
    ? [value.expression]
    : [];
}

/** An expression, down to every literal it can be. */
function resolve(
  node: ts.Node,
  file: File,
  root: string,
  seen: ReadonlySet<ts.Node> = new Set(),
): Known[] {
  if (seen.has(node)) return [];
  const been = new Set(seen).add(node);
  const next = (each: ts.Node, from = file) => resolve(each, from, root, been);
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isNonNullExpression(node)
  ) {
    return next(node.expression);
  }
  if (ts.isConditionalExpression(node)) {
    return [...next(node.whenTrue), ...next(node.whenFalse)];
  }
  if (ts.isBinaryExpression(node)) {
    return [...next(node.left), ...next(node.right)];
  }
  if (ts.isIdentifier(node)) {
    const passed = given(node, file);
    if (passed.length > 0) return passed.flatMap((each) => next(each));
    const found = named(node.text, file, root);
    return found ? next(found.node, found.in) : [];
  }
  if (ts.isPropertyAccessExpression(node)) {
    return next(node.expression).flatMap((of) =>
      at(of, node.name.text, root, been),
    );
  }
  if (ts.isElementAccessExpression(node)) {
    const key = node.argumentExpression;
    // A key picked as it runs can be any of the table's.
    const text = ts.isStringLiteral(key) ? key.text : null;
    return next(node.expression).flatMap((of) => at(of, text, root, been));
  }
  if (ts.isCallExpression(node)) {
    const what = FAILURES[calledAs(node)];
    const said = what === undefined ? undefined : node.arguments[what];
    if (said) return next(said);
    if (node.expression.getText() === "Object.freeze" && node.arguments[0]) {
      return next(node.arguments[0]);
    }
    return next(node.expression).flatMap((called) =>
      returnsOf(called.node).flatMap((each) => next(each, called.in)),
    );
  }
  return [{ node, in: file }];
}

/** Everything a function can answer with. */
function returnsOf(node: ts.Node): ts.Expression[] {
  if (!ts.isFunctionLike(node)) return [];
  if (ts.isArrowFunction(node) && !ts.isBlock(node.body)) return [node.body];
  const found: ts.Expression[] = [];
  const visit = (each: ts.Node) => {
    if (ts.isReturnStatement(each) && each.expression) {
      found.push(each.expression);
    }
    if (!ts.isFunctionLike(each)) ts.forEachChild(each, visit);
  };
  ts.forEachChild(node, visit);
  return found;
}

/** One key of a table, or all of them. */
function at(
  of: Known,
  key: string | null,
  root: string,
  seen: ReadonlySet<ts.Node>,
): Known[] {
  if (!ts.isObjectLiteralExpression(of.node)) return [];
  return of.node.properties.flatMap((property) => {
    if (ts.isSpreadAssignment(property)) {
      return resolve(property.expression, of.in, root, seen).flatMap((spread) =>
        at(spread, key, root, seen),
      );
    }
    const name = property.name?.getText().replace(/^["']|["']$/g, "");
    if (key !== null && name !== key) return [];
    if (ts.isPropertyAssignment(property)) {
      return resolve(property.initializer, of.in, root, seen);
    }
    if (ts.isMethodDeclaration(property))
      return [{ node: property, in: of.in }];
    return ts.isShorthandPropertyAssignment(property)
      ? resolve(property.name, of.in, root, seen)
      : [];
  });
}

function namesOf(node: ts.Node, file: File, root: string): string[] {
  const found = resolve(node, file, root).flatMap(
    ({ node: literal, in: from }) =>
      ts.isStringLiteralLike(literal)
        ? [literal.text]
        : ts.isTemplateExpression(literal)
          ? // `${WORDS.failedTitle}. …`: what it opens with says what it is.
            literal.head.text
            ? [literal.head.text]
            : namesOf(literal.templateSpans[0]!.expression, from, root)
          : [],
  );
  return [...new Set(found)].filter((name) => asWord(name) !== "");
}

/** Every place in a file that gives a sheet, a toast or a copy its name. */
function sitesIn(file: File): ts.Expression[] {
  const sites: ts.Expression[] = [];
  const visit = (node: ts.Node) => {
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      SHEET.test(node.tagName.getText())
    ) {
      sites.push(...propOf(node, SHEET_NAMES));
    }
    const message =
      ts.isCallExpression(node) && node.arguments[TOASTS[calledAs(node)] ?? -1];
    if (message) {
      const name = ts.isObjectLiteralExpression(message)
        ? ["track", "line"]
            .map((key) =>
              message.properties.find((each) => each.name?.getText() === key),
            )
            .find(Boolean)
        : undefined;
      if (!name) sites.push(message);
      else if (ts.isPropertyAssignment(name)) sites.push(name.initializer);
      else if (ts.isShorthandPropertyAssignment(name)) sites.push(name.name);
    }
    ts.forEachChild(node, visit);
  };
  visit(file.source);
  return sites;
}

/** Every sheet's, toast's and copy's name under `dirs` of the app at `root`. */
export function recordedNames(
  root: string,
  dirs: readonly string[],
): RecordedName[] {
  return dirs
    .flatMap((dir) => sourceFiles(join(root, dir)))
    .map(read)
    .flatMap((file) =>
      sitesIn(file).map((site) => ({
        file: relative(root, file.path),
        expression: site.getText().replace(/\s+/g, " "),
        names: namesOf(site, file, root),
      })),
    );
}

/**
 * What somebody has to decide: a name that looks like a quiet feature's and
 * isn't on its list, an expression there whose wording can't be read, and
 * another feature's name that is on the list, so that nobody would learn of it.
 */
export function undecidedNames(found: readonly RecordedName[]): string[] {
  const open = found.flatMap(({ file, expression, names }) => {
    const where = `${file}: ${expression}`;
    if (![file, expression, ...names].some((text) => TELLING.test(text))) {
      return names.some(isQuietWording) ? [where] : [];
    }
    return names.length > 0
      ? names.filter((name) => !isQuietName(asWord(name)))
      : [where];
  });
  return [...new Set(open)].sort();
}

/** The words of an app's screens that nobody decided about. */
export const undecidedScreens = (words: Iterable<string>): string[] =>
  [...new Set(words)]
    .filter((word) => !isQuietName(word) && !OPEN_SCREENS.has(word))
    .sort();
