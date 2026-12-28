import {
  emailReach,
  OFFICER_EMAIL_STATE_OF,
  type OfficerEmailState,
} from "@repo/validation";

/**
 * Copy emails (#8922, #8921): the addresses of the people a list shows, ready
 * to paste into any mail app's To or Bcc, and how many it left out. Apple's
 * hidden addresses refuse mail from anyone but Frapp, and a member who signed
 * in with no address holds a stand-in, so neither is copied.
 */
export type EmailsToCopy = {
  /** Comma-separated, each address once. */
  text: string;
  count: number;
  /** Apple's own, which take mail from Frapp alone. */
  hidden: number;
  missing: number;
  /** Officers who don't share theirs with a council. */
  off: number;
};

export const COPY_EMAILS_WORDS = {
  copy: "Copy emails",
  none: "No emails to copy",
  failed: "Couldn't copy the emails",
} as const;

/** Of people whose address the API already sorted (a council's officers). */
export function emailsToCopy(
  people: readonly { email: string | null; state: OfficerEmailState }[],
): EmailsToCopy {
  const addresses = new Map<string, string>();
  const left = { hidden: 0, missing: 0, off: 0 };
  for (const { email, state } of people) {
    if (state !== "shared") left[state]++;
    else {
      const address = (email ?? "").trim();
      const key = address.toLowerCase();
      if (!addresses.has(key)) addresses.set(key, address);
    }
  }
  return {
    text: [...addresses.values()].join(", "),
    count: addresses.size,
    ...left,
  };
}

/** Of the chapter's own members, whose addresses the list holds as they are. */
export const memberEmailsToCopy = (
  members: readonly { email?: string | null }[],
): EmailsToCopy =>
  emailsToCopy(
    members.map(({ email = null }) => ({
      email,
      state: OFFICER_EMAIL_STATE_OF[emailReach(email)],
    })),
  );

/** "23 emails copied, 1 hidden by Apple, 2 with no email". */
export function emailsCopiedLine({
  count,
  hidden,
  missing,
  off,
}: Omit<EmailsToCopy, "text">): string {
  return [
    count === 1 ? "1 email copied" : `${count} emails copied`,
    ...(hidden > 0 ? [`${hidden} hidden by Apple`] : []),
    ...(missing > 0 ? [`${missing} with no email`] : []),
    ...(off > 0 ? [`${off} not shared`] : []),
  ].join(", ");
}

/** What the copy event says of it: how many, and how many were left out. */
export const emailsCopyFacts = (emails: EmailsToCopy) => ({
  count: emails.count,
  left_out: emails.hidden + emails.missing + emails.off,
});

type Said = { line: string; track: string };

/** Copies them, and says how many and who was left out. */
export async function copyEmails(
  emails: EmailsToCopy,
  {
    copying,
    toast,
    errorToast,
  }: {
    /** The app's `useCopying`. */
    copying: {
      copy: (
        of: string,
        text: () => string,
        label: string,
        facts: ReturnType<typeof emailsCopyFacts>,
      ) => Promise<boolean>;
    };
    toast: (said: Said) => void;
    errorToast: (said: Said) => void;
  },
): Promise<void> {
  const { copy, failed } = COPY_EMAILS_WORDS;
  const took = await copying.copy(
    // Another list is another copy, so Copied goes with the one it was for.
    emails.text,
    () => emails.text,
    copy,
    emailsCopyFacts(emails),
  );
  if (took) {
    toast({ line: emailsCopiedLine(emails), track: "copy-emails: done" });
  } else {
    errorToast({ line: failed, track: "copy-emails: failed" });
  }
}
