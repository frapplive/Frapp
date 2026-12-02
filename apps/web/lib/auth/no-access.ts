/**
 * Whether a member is locked out of the dashboard: their roles grant nothing
 * in their only chapter (#3236). `NoAccessRedirect` sends such a member to
 * `/no-access`, and `/join` uses the same rule to keep from offering them
 * Open chat, which would send them there again (#3850).
 *
 * The rule itself lives in `@repo/hooks/app-gate` since #6447, so the new
 * Frapp's gate reads the same one; this module keeps the name its callers
 * import.
 */
export { isLockedOutOfChapter } from "@repo/hooks/app-gate";
