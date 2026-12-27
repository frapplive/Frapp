import { NEW_TREE_FILES, TEST_FILES } from "./ui-rules.js";

/** Every kit part that reads `useOwnInset` (`packages/ui/src/edge`). */
const OWN_INSET_PARTS = new Set([
  "ActiveFilterChips",
  "EmptyLine",
  "ErrorCard",
  "Group",
  "GroupNote",
  "SectionHeader",
  "SkeletonClassCards",
  "SkeletonHeading",
  "SkeletonTasks",
  "SkeletonTicket",
]);

/** What says whether the inset is taken for what is in it. */
const SAYS_THE_EDGE = new Set([
  "AtInset",
  "EdgeTaken.Provider",
  "Group",
  "Sheet",
]);

const SIDE_KEYS = /^(padding|margin)(Horizontal|Left|Right|Start|End)?$/;

const MESSAGE =
  "This part adds the screen's inset itself, and a box around it here adds it again, so it stands 14 pt further in than the rest of the page: draw it outside that box, or put what shares the box in AtInset (@repo/ui/phone/edge).";

function writtenName(name) {
  if (name.type === "JSXIdentifier") return name.name;
  if (name.type !== "JSXMemberExpression") return "";
  return `${writtenName(name.object)}.${name.property.name}`;
}

/** Whether a style object sets a side to `size.screenInset`. */
function addsTheInset(style) {
  return style.properties.some(
    ({ type, key, value }) =>
      type === "Property" &&
      SIDE_KEYS.test(key.name) &&
      value.type === "MemberExpression" &&
      value.object.name === "size" &&
      value.property.name === "screenInset",
  );
}

/** The style objects a `style` can draw: named, in a list, or by a condition. */
function stylesIn(node, named) {
  switch (node?.type) {
    case "ObjectExpression":
      return [node];
    case "MemberExpression": {
      const style =
        node.object.name === "styles" ? named.get(node.property.name) : null;
      return style ? [style] : [];
    }
    case "ArrayExpression":
      return node.elements.flatMap((entry) => stylesIn(entry, named));
    case "LogicalExpression":
      return stylesIn(node.right, named);
    case "ConditionalExpression":
      return [node.consequent, node.alternate].flatMap((entry) =>
        stylesIn(entry, named),
      );
    default:
      return [];
  }
}

/** The file's `const styles = StyleSheet.create({...})`, by name. */
function namedStyles(program) {
  const named = new Map();
  for (const statement of program.body) {
    if (statement.type !== "VariableDeclaration") continue;
    for (const { id, init } of statement.declarations) {
      const sheet = init?.type === "CallExpression" ? init.arguments[0] : null;
      if (id.name !== "styles" || sheet?.type !== "ObjectExpression") continue;
      for (const entry of sheet.properties) {
        if (entry.value?.type === "ObjectExpression")
          named.set(entry.key.name, entry.value);
      }
    }
  }
  return named;
}

/**
 * `phone-inset/own-inset`: a part that stands at the screen's inset by itself is in
 * no box of the file's that adds the same inset, however far down in it and
 * whatever draws it (a condition, a list, a fragment). About 35 screens' failed
 * cards stood 14 pt in because one was. A box in another file isn't in view.
 */
const ownInset = {
  meta: {
    type: "problem",
    docs: { description: "The phone's inset is added once." },
    schema: [],
  },
  create(context) {
    let named = new Map();
    return {
      Program(program) {
        named = namedStyles(program);
      },
      JSXOpeningElement(node) {
        if (!OWN_INSET_PARTS.has(writtenName(node.name))) return;
        let inside = node.parent;
        for (let at = inside.parent; at; inside = at, at = at.parent) {
          // What an element is handed in a prop isn't in its box.
          if (at.type !== "JSXElement" || inside === at.openingElement)
            continue;
          const { name, attributes } = at.openingElement;
          if (SAYS_THE_EDGE.has(writtenName(name))) return;
          const style = attributes.find(
            (entry) => entry.name?.name === "style",
          );
          if (stylesIn(style?.value?.expression, named).some(addsTheInset)) {
            context.report({ node, message: MESSAGE });
            return;
          }
        }
      },
    };
  },
};

/** The phone's new tree: the screen's inset is added once. */
export const phoneInsetConfig = {
  files: NEW_TREE_FILES,
  ignores: TEST_FILES,
  plugins: { "phone-inset": { rules: { "own-inset": ownInset } } },
  rules: { "phone-inset/own-inset": "error" },
};
