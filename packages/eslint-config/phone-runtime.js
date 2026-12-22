/**
 * What a phone's `AbortSignal` lacks, refused in the phone app and in every
 * shared package it loads (#8708).
 *
 * React Native's `AbortSignal` (the `abort-controller` package) has `aborted`
 * and the `abort` event only. The DOM types say it has more, and a spec runs
 * on Node's full one, so neither caught `signal.throwIfAborted()` failing
 * every chat photo picked on a phone. `@repo/api-sdk/abort` reads a signal the
 * way both can.
 *
 * A rule of its own rather than a `no-restricted-syntax` entry, because a
 * config that sets that rule again (`ui-rules.js`'s do) replaces its options.
 * It goes by name, having no types: `.throwIfAborted` on anything, and
 * `.reason` on anything called `signal` or ending in `Signal`
 * (`ask.signal!.reason`), since a `reason` is a plain field everywhere else.
 */

/** `node` without the `!`, `as` and `?.` wrappers around it. */
function unwrap(node) {
  let inner = node;
  while (
    inner?.type === "TSNonNullExpression" ||
    inner?.type === "TSAsExpression" ||
    inner?.type === "ChainExpression"
  ) {
    inner = inner.expression;
  }
  return inner;
}

/** The name `node` is read by: `signal`, `ask.signal` and `this.signal` alike. */
function nameOf(node) {
  const inner = unwrap(node);
  if (inner?.type === "Identifier") return inner.name;
  if (inner?.type === "MemberExpression" && !inner.computed) {
    return inner.property.name;
  }
  return undefined;
}

const isSignal = (node) => /(^s|S)ignal$/.test(nameOf(node) ?? "");

/** @type {import("eslint").Rule.RuleModule} */
const abortSignal = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      throwIfAborted:
        "A phone's AbortSignal has no throwIfAborted(). Use throwIfAborted(signal) from @repo/api-sdk/abort.",
      reason:
        "A phone's AbortSignal keeps no reason, so this reads undefined there. Use abortReason(signal) from @repo/api-sdk/abort.",
    },
  },
  create: (context) => ({
    MemberExpression(node) {
      const read = node.computed ? undefined : node.property.name;
      if (read === "throwIfAborted") {
        context.report({ node, messageId: "throwIfAborted" });
      } else if (read === "reason" && isSignal(node.object)) {
        context.report({ node, messageId: "reason" });
      }
    },
    VariableDeclarator(node) {
      if (node.id.type !== "ObjectPattern" || !isSignal(node.init)) return;
      for (const property of node.id.properties) {
        const read = property.key?.name;
        if (read === "throwIfAborted" || read === "reason") {
          context.report({ node: property, messageId: read });
        }
      }
    },
  }),
};

/** @type {import("eslint").Linter.Config[]} */
export const phoneRuntimeConfig = [
  {
    plugins: { phone: { rules: { "abort-signal": abortSignal } } },
    rules: { "phone/abort-signal": "error" },
  },
];
