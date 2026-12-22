import { config as baseConfig } from "@repo/eslint-config/base";
import { phoneRuntimeConfig } from "@repo/eslint-config/phone-runtime";

/** @type {import("eslint").Linter.Config[]} */
export default [...baseConfig, ...phoneRuntimeConfig];
