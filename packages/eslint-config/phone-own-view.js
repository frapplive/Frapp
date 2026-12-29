import { namedStyles, stylesIn } from "./named-styles.js";
import { TEST_FILES } from "./ui-rules.js";

// What makes React Native put a View's children in a native view of their own
// (`ViewShadowNode.cpp`, `formsStackingContext`; 0.86.2). With none of these
// they are in the View's parent, so a View that gains or loses its only one
// moves them all. A background, a border and a `testID` aren't among them.
const READ_OR_TOUCHED =
  /^(accessible|accessibilityElementsHidden|accessibilityViewIsModal|aria-hidden|aria-modal|importantForAccessibility|pointerEvents)$/;
/** Counted by being there, so only one that comes and goes is a switch. */
const HANDLER_OR_ID =
  /^(on(Touch|Responder|StartShouldSet|MoveShouldSet|Pointer|Click)\w*|nativeID|id)$/;
const STYLE_KEYS = new Set([
  "display",
  "elevation",
  "filter",
  "isolation",
  "mixBlendMode",
  "opacity",
  "overflow",
  "pointerEvents",
  "shadowColor",
  "transform",
  "zIndex",
]);

const MESSAGE =
  "A View that switches this needs collapsable={false}. Without it each switch moves what is inside to another native parent, which drops the keyboard and can close the app on Android as its screen leaves (#7504).";

const isChoice = (node) =>
  node?.type === "ConditionalExpression" || node?.type === "LogicalExpression";

const isConstant = (node) =>
  node.type === "Literal" ||
  (node.type === "Identifier" && node.name === "undefined") ||
  (node.type === "TemplateLiteral" && node.expressions.length === 0) ||
  (node.type === "TSAsExpression" && isConstant(node.expression));

/** Whether a style can turn one of the keys on or off between renders. */
function switchesStyle(node, named) {
  if (node?.type === "ArrayExpression")
    return node.elements.some((entry) => switchesStyle(entry, named));
  const says = (style, when = () => true) =>
    style.properties.some(
      ({ type, key, value }) =>
        type === "Property" && STYLE_KEYS.has(key.name) && when(value),
    );
  if (isChoice(node)) return stylesIn(node, named).some((style) => says(style));
  return node?.type === "ObjectExpression" && says(node, isChoice);
}

function switches({ name, value }, named) {
  const expression =
    value?.type === "JSXExpressionContainer" ? value.expression : null;
  if (!expression) return false;
  if (READ_OR_TOUCHED.test(name.name)) return !isConstant(expression);
  if (HANDLER_OR_ID.test(name.name)) return isChoice(expression);
  return name.name === "style" && switchesStyle(expression, named);
}

/** Told to, or because nothing in it is ever touched. */
const keepsItsView = ({ name, value }) =>
  (name?.name === "collapsable" && value?.expression?.value === false) ||
  (name?.name === "pointerEvents" && value?.value === "none");

/**
 * `phone-own-view/switched`: a View whose children would change native parents
 * keeps a native view of its own. A look's own switches are `phoneLook`'s to
 * keep (`packages/ui/src/look/phone.ts`); a style from another file isn't in
 * view. Pressable, Reanimated's views, ScrollView and Text always keep theirs.
 */
const switched = {
  meta: {
    type: "problem",
    docs: { description: "A View that switches keeps its own native view." },
    schema: [],
  },
  create(context) {
    let named = new Map();
    return {
      Program(program) {
        named = namedStyles(program);
      },
      JSXOpeningElement({ name, attributes }) {
        if (name.name !== "View" || attributes.some(keepsItsView)) return;
        const found = attributes.find(
          (entry) => entry.type === "JSXAttribute" && switches(entry, named),
        );
        if (found) context.report({ node: found, message: MESSAGE });
      },
    };
  },
};

/** Every phone drawing, the app's own and the shared parts'. */
export const phoneOwnViewConfig = {
  files: ["**/*.tsx"],
  ignores: [...TEST_FILES, "**/*.web.tsx"],
  plugins: { "phone-own-view": { rules: { switched } } },
  rules: { "phone-own-view/switched": "error" },
};
