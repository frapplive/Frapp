/** The style objects a `style` can draw: named, in a list, or by a condition. */
export function stylesIn(node, named) {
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
export function namedStyles(program) {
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
