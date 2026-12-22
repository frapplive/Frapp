import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";

/**
 * Finds every kit control, sheet, menu action and toast whose recorded name
 * would be built at runtime (#8313). A kit control is recorded under its
 * `track`, or else its label, so the label must be fixed wording written in
 * code: a label built from data could carry a member's name or a title into
 * PostHog. Each app's `ui/press-name-coverage.spec.ts` runs this over its
 * new tree and fails on what it finds.
 *
 * Fixed wording is: a string, a template with nothing put in it, words from
 * a constant (`INVITE_WORDS.copyLink`, an ALL_CAPS root), a choice between
 * fixed wordings (`a ? B : C`, `a ?? B`), and `errorCopy(error, …)`, whose
 * every answer is the shared copy's. Anything else needs a `track`.
 */
export type PressNameRules = {
  /**
   * Kit elements, and where each takes its name: a prop, or `children`.
   * An element with a `track` prop is passed. Props spread into it don't
   * pass it: the name it is given here is still checked.
   */
  elements: Readonly<Record<string, readonly string[]>>;
  /** The toast function's name: its `line` is the toast's name. */
  toast: string;
};

/** An object with a label and one of these is an action a kit control draws. */
const ACTION_KEYS = new Set(["onPress", "onSelect", "onAction"]);

export type PressNameFinding = {
  /** Path from the scanned root, and line. */
  file: string;
  line: number;
  /** Where the name comes from: `Button label`, `toast line`, `action label`. */
  what: string;
  /** The expression, as written. */
  expression: string;
  /** Where to put the `track`: a JSX attribute, or an object property. */
  form: "attribute" | "property";
  /**
   * Character offset to insert the `track` at: before the element's first
   * prop, or just after the object's label.
   */
  insertAt: number;
};

const CONSTANT_ROOT = /^[A-Z][A-Z0-9_]*$/;

/**
 * Words read out of a constant: `INVITE_WORDS.copyLink`, and
 * `AI_REPORT_COPY.titles[subject]` too, whatever the key, because every
 * value the table holds is wording written in code.
 */
function rootIsConstant(node: ts.Expression): boolean {
  let at: ts.Expression = node;
  while (
    ts.isPropertyAccessExpression(at) ||
    ts.isElementAccessExpression(at)
  ) {
    at = at.expression;
  }
  return ts.isIdentifier(at) && CONSTANT_ROOT.test(at.text);
}

/**
 * The file's `const` bindings, by name: a name bound to fixed wording (`const
 * title = INVITE_WORDS.copyLink`) is fixed wording too. A name bound more
 * than once is fixed only where every binding is, and a name also bound some
 * other way (a parameter, a `let`, a destructured name) is never fixed: the
 * lookup doesn't follow scope, so a parameter `line` would otherwise borrow
 * an unrelated `const line` elsewhere in the file. `null` marks such a
 * binding.
 */
type Consts = Map<string, (ts.Expression | null)[]>;

function namesIn(name: ts.BindingName, out: string[]): string[] {
  if (ts.isIdentifier(name)) out.push(name.text);
  else
    for (const element of name.elements) {
      if (ts.isBindingElement(element)) namesIn(element.name, out);
    }
  return out;
}

function constsOf(source: ts.SourceFile): Consts {
  const consts: Consts = new Map();
  const bind = (name: string, value: ts.Expression | null) => {
    const list = consts.get(name) ?? [];
    list.push(value);
    consts.set(name, list);
  };
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node)) {
      const isConst =
        ts.isVariableDeclarationList(node.parent) &&
        (node.parent.flags & ts.NodeFlags.Const) !== 0;
      if (isConst && ts.isIdentifier(node.name) && node.initializer) {
        bind(node.name.text, node.initializer);
      } else {
        for (const name of namesIn(node.name, [])) bind(name, null);
      }
    } else if (ts.isParameter(node) || ts.isBindingElement(node)) {
      for (const name of namesIn(node.name, [])) bind(name, null);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return consts;
}

/** Whether an expression is fixed wording written in code. */
export function isFixed(
  node: ts.Node | undefined,
  consts: Consts = new Map(),
  seen: Set<string> = new Set(),
): boolean {
  if (!node) return false;
  const fixed = (next: ts.Node | undefined) => isFixed(next, consts, seen);
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return true;
  }
  if (ts.isNumericLiteral(node)) return true;
  if (ts.isJsxText(node)) return true;
  // An element among a control's children (its symbol) carries no words of
  // its own: the kit names a control by its text alone.
  if (
    ts.isJsxElement(node) ||
    ts.isJsxSelfClosingElement(node) ||
    ts.isJsxFragment(node)
  ) {
    return true;
  }
  if (
    node.kind === ts.SyntaxKind.NullKeyword ||
    node.kind === ts.SyntaxKind.TrueKeyword ||
    node.kind === ts.SyntaxKind.FalseKeyword ||
    (ts.isIdentifier(node) && node.text === "undefined")
  ) {
    return true;
  }
  if (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
  ) {
    return fixed(node.right);
  }
  if (ts.isJsxExpression(node)) return fixed(node.expression);
  if (ts.isParenthesizedExpression(node)) return fixed(node.expression);
  if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) {
    return fixed(node.expression);
  }
  if (ts.isNonNullExpression(node)) return fixed(node.expression);
  if (ts.isConditionalExpression(node)) {
    return fixed(node.whenTrue) && fixed(node.whenFalse);
  }
  if (
    ts.isBinaryExpression(node) &&
    (node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken ||
      node.operatorToken.kind === ts.SyntaxKind.BarBarToken)
  ) {
    return fixed(node.left) && fixed(node.right);
  }
  if (ts.isTemplateExpression(node)) {
    return node.templateSpans.every((span) => fixed(span.expression));
  }
  if (ts.isIdentifier(node)) {
    if (CONSTANT_ROOT.test(node.text)) return true;
    const bound = consts.get(node.text);
    if (!bound || seen.has(node.text)) return false;
    seen.add(node.text);
    const all = bound.every((value) => fixed(value ?? undefined));
    seen.delete(node.text);
    return all;
  }
  if (
    ts.isPropertyAccessExpression(node) ||
    ts.isElementAccessExpression(node)
  ) {
    return rootIsConstant(node);
  }
  if (ts.isCallExpression(node)) {
    const callee = node.expression.getText();
    // The shared failure copy: every answer it gives is fixed wording.
    if (callee === "errorCopy") {
      return node.arguments.length < 2 || fixed(node.arguments[1]);
    }
    if (callee === "toastLine") {
      return node.arguments.every((argument) => fixed(argument));
    }
  }
  return false;
}

function attribute(
  element: ts.JsxOpeningLikeElement,
  name: string,
): ts.JsxAttribute | undefined {
  return element.attributes.properties.find(
    (property): property is ts.JsxAttribute =>
      ts.isJsxAttribute(property) && property.name.getText() === name,
  );
}

function childrenOf(element: ts.JsxOpeningLikeElement): ts.Node[] {
  if (!ts.isJsxOpeningElement(element)) return [];
  const parent = element.parent;
  return parent.children.filter(
    (child) => !(ts.isJsxText(child) && child.containsOnlyTriviaWhiteSpaces),
  );
}

type NamedProperty =
  ts.PropertyAssignment | ts.ShorthandPropertyAssignment | ts.MethodDeclaration;

function propertyNamed(
  object: ts.ObjectLiteralExpression,
  name: string,
): NamedProperty | undefined {
  return object.properties.find(
    (property): property is NamedProperty =>
      (ts.isPropertyAssignment(property) ||
        ts.isShorthandPropertyAssignment(property) ||
        ts.isMethodDeclaration(property)) &&
      property.name.getText() === name,
  );
}

function valueOf(property: NamedProperty): ts.Node {
  return ts.isPropertyAssignment(property)
    ? property.initializer
    : property.name;
}

/** Every file under `dir` the scan reads: source, not specs. */
export function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) &&
      !/\.(spec|test)\.tsx?$/.test(entry.name)
      ? [path]
      : [];
  });
}

/** The names that would be built at runtime, under `root`. */
export function findBuiltPressNames(
  root: string,
  rules: PressNameRules,
): PressNameFinding[] {
  const found: PressNameFinding[] = [];
  for (const path of sourceFiles(root)) {
    const text = readFileSync(path, "utf8");
    const source = ts.createSourceFile(
      path,
      text,
      ts.ScriptTarget.Latest,
      true,
      path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    const file = relative(root, path);
    const consts = constsOf(source);
    const fixed = (node: ts.Node | undefined) => isFixed(node, consts);
    const note = (
      node: ts.Node,
      what: string,
      expression: ts.Node | undefined,
      form: PressNameFinding["form"],
      insertAt: number,
    ) => {
      found.push({
        file,
        line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1,
        what,
        expression: expression ? expression.getText() : "(none)",
        form,
        insertAt,
      });
    };
    const visit = (node: ts.Node) => {
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        const tag = node.tagName.getText();
        const sources = rules.elements[tag];
        const firstProp =
          node.attributes.properties[0]?.getStart() ?? node.tagName.getEnd();
        if (sources && !attribute(node, "track")) {
          for (const from of sources) {
            if (from === "children") {
              const kids = childrenOf(node);
              const built = kids.find((kid) => !fixed(kid));
              if (built) {
                note(node, `${tag} children`, built, "attribute", firstProp);
              }
              break;
            }
            // The name is the first of these the element has.
            const prop = attribute(node, from);
            if (!prop) continue;
            if (!fixed(prop.initializer)) {
              note(
                node,
                `${tag} ${from}`,
                prop.initializer,
                "attribute",
                firstProp,
              );
            }
            break;
          }
        }
      }
      if (ts.isObjectLiteralExpression(node)) {
        const label = propertyNamed(node, "label");
        const acts = node.properties.some(
          (property) =>
            property.name && ACTION_KEYS.has(property.name.getText()),
        );
        if (label && acts && !propertyNamed(node, "track")) {
          const value = valueOf(label);
          if (!fixed(value)) {
            note(node, "action label", value, "property", label.getEnd());
          }
        }
      }
      if (
        ts.isCallExpression(node) &&
        node.expression.getText() === rules.toast &&
        node.arguments[0] &&
        ts.isObjectLiteralExpression(node.arguments[0])
      ) {
        const message = node.arguments[0];
        const line = propertyNamed(message, "line");
        if (line && !propertyNamed(message, "track") && !fixed(valueOf(line))) {
          note(node, "toast line", valueOf(line), "property", line.getEnd());
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return found;
}
