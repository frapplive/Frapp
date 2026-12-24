import { config as reactInternalConfig } from "@repo/eslint-config/react-internal";
import {
  controlsShareASizeConfig,
  mobileUiSyntaxExcept,
  NEW_TREE_FILES,
  MOBILE_SYMBOL_HOME_FILES,
  newTreeMobileSyntax,
  newTreeMobileSyntaxExcept,
  systemAlert,
  TEST_FILES,
} from "@repo/eslint-config/ui-rules";
import { pairedConfigs } from "@repo/eslint-config/ui-pairs";

/**
 * A dynamic `import()` of a non-Expo-Go native module (see the rule below).
 * Named so the spec override can keep it while dropping the emoji rule.
 */
const nativeModuleImport = {
  selector:
    "ImportExpression > Literal[value=/^(@stripe\\/stripe-react-native|react-native-keyboard-controller|expo-notifications|expo-apple-authentication|expo-audio|expo-speech-recognition|react-native-webview|expo-media-library|@react-native-google-signin\\/google-signin)($|\\/)/]",
  message:
    "Dynamic import() of a non-Expo-Go native module is still an import. Go through the isolation module (@/lib/keyboard, @/lib/notifications/push, @/lib/apple-auth, @/lib/google-auth, @/lib/minutes/recorder/device, @/lib/dictation/speech, @/lib/webview, @/lib/media-library).",
};

/** The manipulator's own ways to render a picture; specs may mock them. */
const pictureRender = {
  selector:
    "ImportDeclaration[source.value='expo-image-manipulator'] > :matches(ImportNamespaceSpecifier, ImportDefaultSpecifier, ImportSpecifier[imported.name=/anipulat/][importKind!='type'])",
  message:
    "Render a picture with withImage from @/lib/render-image. On Android a render is lost when its context is garbage-collected before it is done (#9010).",
};

/** Android's own screens, opened from one place; specs may mock them. */
const systemScreen = {
  selector:
    ":matches(MemberExpression > Identifier.property, ImportSpecifier > Identifier.imported)[name=/^(launchImageLibraryAsync|launchCameraAsync|getDocumentAsync|shareAsync)$/]",
  message:
    "Open the library, the camera, files or the share sheet through @/lib/system-screens. Opened while a menu is still closing, Android loses what the member picks (#9010).",
};

/** @type {import("eslint").Linter.Config[]} */
export default [
  // Written by scripts/build-pdf-viewer.cjs on every Metro start; gitignored.
  { ignores: ["lib/pdf-viewer/viewer-html.generated.js"] },
  ...reactInternalConfig,
  {
    // CommonJS config files Node loads: the app's own, each Xcode
    // target's `expo-target.config.js` (#6024), and the build scripts
    // Metro's config runs (`scripts/build-pdf-viewer.cjs`, #7300).
    files: ["*.js", "targets/*/expo-target.config.js", "scripts/**/*.cjs"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
      "no-undef": "off",
    },
  },
  {
    // Non-Expo-Go native modules crash Go at launch if imported directly
    // (#937 Expo Go rules). They live behind isolation modules with a runtime
    // execution-environment check; only those files may touch the raw package.
    // `patterns` (not `paths`) so subpath imports are caught too. Severity
    // renders as a warning because the shared config's eslint-plugin-only-warn
    // downgrades everything process-wide — enforcement still holds: the lint
    // script runs `--max-warnings 0`, so any hit fails lint and CI.
    files: ["**/*.{js,jsx,ts,tsx}"],
    // `lib/payments/*` and `lib/notifications/*` are deliberately NOT ignored:
    // after the platform split each package is reached only through a `require()`
    // in its `*-module.native.ts`, which this rule does not cover
    // (`@typescript-eslint/no-require-imports` does, disabled inline there). So
    // the guard still fires if anyone adds a real `import` back to any of them.
    ignores: ["lib/keyboard.tsx"],
    rules: {
      // `no-restricted-imports` sees static `import` declarations and `require`
      // calls, but **not** dynamic `import()` — which is precisely the form
      // someone reaching for "just make it lazy" would write, and the form that
      // puts the specifier back in the web/SSR graph and kills
      // `expo export --platform web`. This closes that hole.
      "no-restricted-syntax": [
        "error",
        // The owner's UI rulings a syntax tree can check
        // (packages/eslint-config/ui-rules.js). They share this one entry
        // because a second config object setting the rule would replace it.
        ...mobileUiSyntaxExcept([]),
        nativeModuleImport,
        pictureRender,
        systemScreen,
      ],
      "no-restricted-imports": [
        "error",
        {
          // Not a native-module guard: a screen that picks React Native's
          // avoiding view itself is how the chat thread came to switch it off
          // on Android, where the app-wide KeyboardProvider stops the window
          // resizing (#3346). `KeyboardAvoidingArea` makes that choice once.
          paths: [
            {
              name: "react-native",
              importNames: ["KeyboardAvoidingView"],
              message:
                "Use KeyboardAvoidingArea from @/lib/keyboard. On Android store builds React Native's view does nothing under the app-wide KeyboardProvider.",
            },
            {
              // A Modal is its own native window, so it draws over
              // ClientPolicyGate's update prompt. The last one, the task photo viewer, left in #6330.
              name: "react-native",
              importNames: ["Modal"],
              message:
                "Draw a sheet, menu or dialog through Layer (frapp/ui/layer.tsx), or use the kit's Sheet, Menu or Dialog. A Modal is its own native window and draws over the update prompt.",
            },
          ],
          patterns: [
            {
              group: [
                "react-native-keyboard-controller",
                "react-native-keyboard-controller/*",
              ],
              message:
                "Import via @/lib/keyboard — a direct import crashes Expo Go at launch.",
            },
            {
              group: [
                "@stripe/stripe-react-native",
                "@stripe/stripe-react-native/*",
              ],
              message:
                "No isolation module wraps Stripe since dues's front end went (#7928): build one like @/lib/notifications/push first. A direct import crashes Expo Go at launch.",
            },
            {
              group: ["expo-notifications", "expo-notifications/*"],
              message:
                "Import via @/lib/notifications/push — remote push does not run in Expo Go and the package links native modules at import.",
            },
            {
              group: ["expo-audio", "expo-audio/*"],
              message:
                "Import via @/lib/minutes/recorder/device. The recorder needs the store build's background-recording service and microphone string, so it is absent in Expo Go and on web.",
            },
            {
              group: ["expo-speech-recognition", "expo-speech-recognition/*"],
              message:
                "Import via @/lib/dictation/speech. The package reads its native module at import, which crashes Expo Go, and on web it would run the browser's recogniser, which Ask doesn't offer.",
            },
            {
              group: ["expo-media-library", "expo-media-library/*"],
              message:
                "Import via @/lib/media-library. A build before 0.17.0 has no native media library, and the package requires its native module at import, which also kills expo export --platform web.",
            },
            {
              group: ["react-native-webview", "react-native-webview/*"],
              message:
                "Import via @/lib/webview. A store build from before #6431 has no native WebView, and the package reads its native module at import, which also kills expo export --platform web.",
            },
            {
              group: [
                "expo-apple-authentication",
                "expo-apple-authentication/*",
              ],
              message:
                "Import via @/lib/apple-auth — a direct import kills expo export --platform web the same way Stripe does.",
            },
            {
              group: [
                "@react-native-google-signin/google-signin",
                "@react-native-google-signin/google-signin/*",
              ],
              message:
                "Import via @/lib/google-auth — the package reads its native module at import, which crashes Expo Go and kills expo export --platform web.",
            },
          ],
        },
      ],
    },
  },
  {
    // The new tree (UI cutover, #6440) draws from its own tokens only
    // (spec/ui/cutover.md § The fence): no colour, size or face written where
    // a token belongs. The values live in `@repo/theme/tokens` (#6444), so
    // no file here is exempt, frapp/theme.ts included: it only adapts them.
    // Restates the native-module guard, as below.
    files: NEW_TREE_FILES,
    rules: {
      "no-restricted-syntax": [
        "error",
        ...mobileUiSyntaxExcept([]),
        ...newTreeMobileSyntax,
        nativeModuleImport,
        pictureRender,
        systemScreen,
      ],
    },
  },
  // Controls side by side share one height (#8315), a rule of its own so
  // the `no-restricted-syntax` objects below never replace it.
  controlsShareASizeConfig,
  // New-tree files excused from one of #6685's rules, each with its reason.
  // Every other rule still applies, and the token rules are never excused.
  ...[
    // A measurement harness: its timings are what it measures, not the look.
    { files: ["frapp/dev/glass-test.tsx"], except: ["numberConstant"] },
    // #6911 (after #6899): the toast's life moves to `timing.toast`.
    { files: ["frapp/ui/toast.tsx"], except: ["numberConstant"] },
    // #6911 (after #6908): the field's target moves to a size token.
    { files: ["frapp/ui/field.tsx"], except: ["sizeStep"] },
    // The symbol map: the one new-tree file that imports an icon set.
    { files: MOBILE_SYMBOL_HOME_FILES, except: ["iconSet"] },
  ].map(({ files, except }) => ({
    files,
    rules: {
      "no-restricted-syntax": [
        "error",
        ...mobileUiSyntaxExcept([]),
        ...newTreeMobileSyntaxExcept(except),
        nativeModuleImport,
        pictureRender,
        systemScreen,
      ],
    },
  })),
  // A registered web and phone pair's shells (#7629, ui-pairs.js) read each
  // glyph their anatomy names from it; every new-tree rule still holds.
  // `scripts/ui-pairs.test.mjs` proves this reaches every registered shell.
  ...pairedConfigs("mobile", [
    ...mobileUiSyntaxExcept([]),
    ...newTreeMobileSyntax,
    nativeModuleImport,
    pictureRender,
    systemScreen,
  ]),
  {
    // Specs use emoji as members' own content (a reaction, a message body);
    // they keep the native-module guard. A later object replaces the rule's
    // options, so this one restates the guard (ui-rules.js).
    files: TEST_FILES,
    rules: {
      "no-restricted-syntax": [
        "error",
        ...mobileUiSyntaxExcept(["emoji", "systemMenu"]),
        nativeModuleImport,
      ],
    },
  },
  {
    // `lib/` serves both trees: it asks in Frapp's own dialog (#7947), and
    // only `lib/ask.ts` may fall back to the system alert. Restates the
    // native-module guard, as above.
    files: ["lib/**/*.{ts,tsx}"],
    ignores: ["lib/ask.ts", "lib/keyboard.tsx", ...TEST_FILES],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...mobileUiSyntaxExcept([]),
        ...systemAlert,
        nativeModuleImport,
        pictureRender,
        systemScreen,
      ],
    },
  },
  {
    // The keyboard isolation module is outside the native-module guard above,
    // which would otherwise leave it outside the UI rules too.
    files: ["lib/keyboard.tsx"],
    rules: {
      "no-restricted-syntax": ["error", ...mobileUiSyntaxExcept([])],
    },
  },
];
