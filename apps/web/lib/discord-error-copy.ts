import type { ErrorCopyOptions } from "@repo/hooks/error-copy";

/**
 * The routes that link a member's own Discord account write each refusal for
 * the member reading it, so Linked apps lets one through `getErrorMessage`
 * when it reads as a sentence.
 */
export const DISCORD_ROUTES_WRITE_FOR_MEMBERS: ErrorCopyOptions = {
  serverWritesForMembers: true,
};
