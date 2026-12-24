import { emailReach } from "@repo/validation";

/**
 * Copy emails (#8922): the addresses of the people a Directory list shows,
 * ready to paste into any mail app's To or Bcc, and how many it left out.
 * Apple's hidden addresses refuse mail from anyone but Frapp, and a member
 * who signed in with no address holds a stand-in, so neither is copied.
 */
export type DirectoryEmails = {
  /** Comma-separated, each address once. */
  text: string;
  count: number;
  hidden: number;
  missing: number;
};

export function directoryEmails(
  members: readonly { email?: string | null }[],
): DirectoryEmails {
  const addresses = new Map<string, string>();
  let hidden = 0;
  let missing = 0;
  for (const member of members) {
    const reach = emailReach(member.email);
    if (reach === "hidden") hidden++;
    else if (reach === "none") missing++;
    else {
      const address = (member.email ?? "").trim();
      const key = address.toLowerCase();
      if (!addresses.has(key)) addresses.set(key, address);
    }
  }
  return {
    text: [...addresses.values()].join(", "),
    count: addresses.size,
    hidden,
    missing,
  };
}

/** "23 emails copied, 1 hidden by Apple, 2 with no email". */
export function emailsCopiedLine({
  count,
  hidden,
  missing,
}: Omit<DirectoryEmails, "text">): string {
  return [
    count === 1 ? "1 email copied" : `${count} emails copied`,
    ...(hidden > 0 ? [`${hidden} hidden by Apple`] : []),
    ...(missing > 0 ? [`${missing} with no email`] : []),
  ].join(", ");
}
