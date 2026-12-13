/**
 * Claiming a vacant presidency (#7517; spec/behavior/rbac.md § Presidency
 * Transfer "Edge case"): the words both apps' new shells say it with, and the
 * one line that says who can claim it. Web's shell bar
 * (`apps/web/frapp/shell/shell-notices.tsx`), the phone's shell pill
 * (`apps/mobile/frapp/shell/presidency-claim.tsx`) and both Roles and
 * permissions pages read them, so the four say it the same way. The legacy
 * banner (`apps/web/components/roles/presidency.tsx`) keeps its own copy,
 * since legacy UI is frozen.
 */
export const PRESIDENCY_CLAIM_WORDS = {
  title: "This chapter needs a new President",
  checking: "Checking who can claim it…",
  // Distinct from `nobody` below: a failed read means eligibility could not
  // be told, not that it was checked and came back empty. Conflating the two
  // told an eligible officer to contact support over a network blip.
  checkFailed: "Couldn't check who can claim it. Retry in a moment.",
  eligibleAs: (role: string) =>
    `As the highest-ranked remaining officer (${role}), you can claim the presidency now.`,
  eligible: "You can claim the presidency now.",
  onlyRole: (role: string) =>
    `Only a member holding the ${role} role can claim it right now.`,
  nobody:
    "No eligible officer role was found. Contact Frapp support to resolve this.",
  claim: "Claim presidency",
  confirmTitle: "Claim the presidency?",
  confirmBody:
    "You will immediately hold every permission the President role carries. Only a future presidency transfer can move it again.",
  claimed: "You are now the President of this chapter.",
  claimFailed: "Couldn't claim presidency",
  // The fallback for a refusal `errorCopy` has no sentence for; a 409 (someone
  // claimed it first) and a 403 (not the next officer) have their own in
  // `SERVER_MESSAGE_COPY`.
  claimFailedReason:
    "You may not be eligible, or someone else already claimed it.",
} as const;

/** What `GET /v1/roles/presidency-claim-status` says about the caller. */
export type PresidencyClaimStatusRead = {
  eligible: boolean;
  next_role_name: string | null;
};

/**
 * The one line under "This chapter needs a new President": checking, a read
 * that failed, the caller's own claim, whose role can claim it, or nobody's.
 */
export function presidencyClaimLine(read: {
  pending: boolean;
  failed: boolean;
  status: PresidencyClaimStatusRead | undefined;
}): string {
  const words = PRESIDENCY_CLAIM_WORDS;
  if (read.failed) return words.checkFailed;
  if (read.pending || !read.status) return words.checking;
  const { eligible, next_role_name: role } = read.status;
  if (eligible) return role ? words.eligibleAs(role) : words.eligible;
  return role ? words.onlyRole(role) : words.nobody;
}
