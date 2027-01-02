import globals from "globals";
import { config } from "@repo/eslint-config/base";

// Draws on canvases in a browser or a WebView, so DOM globals are right here.
export default [...config, { languageOptions: { globals: globals.browser } }];
