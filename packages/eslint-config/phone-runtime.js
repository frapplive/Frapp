/**
 * What a phone's JavaScript lacks that TypeScript and Node both have, refused
 * by name in every package the phone app loads (#8708).
 *
 * React Native's `AbortSignal` (the `abort-controller` package) has `aborted`
 * and the `abort` event only. The DOM types say it has more, and a spec runs
 * on Node's full one, so neither caught `signal.throwIfAborted()` failing
 * every chat photo picked on a phone. `@repo/hooks/abort` reads a signal the
 * way both can.
 *
 * Its own rule rather than a `no-restricted-syntax` entry, because a config
 * that sets that rule again (`ui-rules.js`'s do) replaces its options.
 *
 * @type {import("eslint").Linter.Config[]}
 */
export const phoneRuntimeConfig = [
  {
    rules: {
      "no-restricted-properties": [
        "error",
        {
          property: "throwIfAborted",
          message:
            "A phone's AbortSignal has no throwIfAborted(). Use throwIfAborted(signal) from @repo/hooks/abort.",
        },
        {
          object: "signal",
          property: "reason",
          message:
            "A phone's AbortSignal keeps no reason, so this reads undefined there. Use abortReason(signal) from @repo/hooks/abort.",
        },
      ],
    },
  },
];
