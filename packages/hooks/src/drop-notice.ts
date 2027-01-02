/** What a member does that ends the uploads under way on this device. */
export type DropAction = "switch" | "sign-out" | "delete-account";

const DOING: Record<DropAction, string> = {
  switch: "Switching chapters",
  "sign-out": "Signing out",
  "delete-account": "Deleting your account",
};

/**
 * What `action` would drop, as a sentence for its confirm dialog: "2 files you
 * sent aren't uploaded yet. Signing out drops them." Null when nothing would.
 */
export function dropNotice(
  count: number,
  [one, many]: readonly [one: string, many: string],
  action: DropAction,
): string | null {
  if (count === 0) return null;
  const what = count === 1 ? `1 ${one} isn't` : `${count} ${many} aren't`;
  return `${what} uploaded yet. ${DOING[action]} drops ${count === 1 ? "it" : "them"}.`;
}
