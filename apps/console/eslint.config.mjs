// The console is one Node process (src/: no DOM, and nothing from the member apps) that serves its own React pages (web/).
import { isomorphicConfig } from "@repo/eslint-config/isomorphic";
import { config as reactConfig } from "@repo/eslint-config/react-internal";

const WEB = ["web/**/*.{ts,tsx}"];
const noDom = isomorphicConfig.at(-1).rules["no-restricted-globals"];

export default [
  ...isomorphicConfig,
  { ignores: ["dist/**"] },
  // The build script is plain JavaScript run by Node, with no types to tell the linter what Node provides.
  { files: ["scripts/**/*.mjs"], languageOptions: { globals: { process: "readonly", console: "readonly" } } },
  ...reactConfig.map((config) => ({ ...config, files: WEB })),
  {
    files: WEB,
    rules: {
      "no-restricted-globals": "off",
      // The content security policy allows styles from the bundle's stylesheet alone, so a `style` prop would be dropped by the browser.
      "react/forbid-dom-props": ["error", { forbid: ["style"] }],
      "react/forbid-component-props": ["error", { forbid: ["style"] }],
      // No server code reaches the browser's bundle: a page asks the server over HTTP. A type costs nothing at run time.
      "@typescript-eslint/no-restricted-imports": [
        "error",
        { patterns: [{ group: ["**/src/**"], allowTypeImports: true, message: "A React page imports no server code; read it over HTTP (web/api.ts)." }] },
      ],
    },
  },
  // No phone runs the console: Node and the browser both have the whole of `AbortSignal`.
  { rules: { "phone/abort-signal": "off" } },
  // The table of moved routes is also bundled into the server, so it stays as DOM-free as src/.
  { files: ["web/routes.ts"], rules: { "no-restricted-globals": noDom } },
];
