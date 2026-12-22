import { useMemo, useState } from "react";
import {
  dedupeEmails,
  isInviteEmail,
  MAX_INVITE_EMAILS,
  splitAddresses,
} from "@repo/validation";
import { DIRECTORY_WORDS as WORDS } from "./directory-page";
import {
  grantedRoleNames,
  NO_ROLE_LABEL,
  useInviteRoleChoices,
  type InviteRoleChoice,
} from "./invite-role-choices";
import {
  chapterLinkExpiryLabel,
  useChapterLinks,
  useCreateChapterLink,
  useEmailInvites,
  type ChapterLink,
} from "./use-invites";

/** The roles the invite sheet offers, as `useInviteRoleChoices` reads them. */
type Roles = Pick<
  ReturnType<typeof useInviteRoleChoices>,
  "defaultRole" | "everyone" | "bases" | "extras"
>;

type Pick_ = { base: string | null; extras: readonly string[] };

const has = (list: readonly InviteRoleChoice[], name: string | null) =>
  name !== null && list.some((choice) => choice.name === name);

/**
 * What an invite's "Joins as" holds (#8315, Paul: "the normal role selector
 * and select multiple roles if desired"): one base role or none, and any
 * other roles beside it. It starts on the chapter's default invite role, a
 * base role as the base and any other as a tick. A pick that has since left
 * the offered roles drops out.
 *
 * - `primary` is the role the API's `role` takes: the base, else the first
 *   tick, else Everyone (no role). Undefined only when there is none of
 *   those (the roles are still loading, or the caller can't invite into
 *   Everyone and ticked nothing), and then nothing is sent.
 * - `extraRoles` are the rest, for the API's `extra_roles`.
 * - `summary` is what the row and the link's line say: "Alumni, Social
 *   Chair", or "No role".
 */
export function useInviteJoinsAs(roles: Roles) {
  const [chosen, setChosen] = useState<Pick_ | null>(null);
  const start = useMemo((): Pick_ => {
    const named = roles.defaultRole ?? null;
    if (has(roles.bases, named)) return { base: named, extras: [] };
    if (named !== null && has(roles.extras, named)) {
      return { base: null, extras: [named] };
    }
    return { base: null, extras: [] };
  }, [roles.defaultRole, roles.bases, roles.extras]);
  const raw = chosen ?? start;
  const base = has(roles.bases, raw.base) ? raw.base : null;
  // In the roles' own order, whatever order they were ticked in.
  const ticked = roles.extras.filter((choice) =>
    raw.extras.includes(choice.name),
  );
  const extras = ticked.map((choice) => choice.name);
  const primary = base ?? extras[0] ?? roles.everyone?.name;
  const extraRoles = extras.filter((name) => name !== primary);
  const baseChoice = roles.bases.find((choice) => choice.name === base);
  const summary =
    [baseChoice, ...ticked]
      .map((choice) => choice?.label)
      .filter(Boolean)
      .join(", ") || NO_ROLE_LABEL;
  return {
    base,
    extras,
    primary,
    extraRoles,
    summary,
    setBase: (next: string | null) => setChosen({ base: next, extras }),
    toggle: (name: string, on: boolean) =>
      setChosen({
        base,
        extras: on
          ? [...extras, name]
          : extras.filter((extra) => extra !== name),
      }),
    reset: () => setChosen(null),
    /**
     * Whether a chapter link grants exactly these roles, whichever of them
     * it was made under (Everyone + Treasurer gives what Treasurer does).
     */
    fits: (link: Pick<ChapterLink, "role" | "extraRoles">) => {
      if (primary === undefined) return false;
      const want = new Set(grantedRoleNames(primary, extraRoles));
      const gives = new Set(grantedRoleNames(link.role, link.extraRoles));
      return want.size === gives.size && [...want].every((n) => gives.has(n));
    },
  };
}

/**
 * The invite sheet's state on web and the phone alike (#8315): the
 * addresses typed so far, what Send waits for, the roles a new member joins
 * with, and the chapter link that grants those same roles. Each platform
 * draws it and says the outcome its own way.
 */
export function useInviteDraft({ open }: { open: boolean }) {
  const [emails, setEmails] = useState<string[]>([]);
  const [typed, setTyped] = useState("");
  const roles = useInviteRoleChoices();
  const joinsAs = useInviteJoinsAs(roles);
  const sending = useEmailInvites();
  const linksRead = useChapterLinks({ enabled: open });
  const making = useCreateChapterLink();
  const link =
    linksRead.data?.links.find(
      (entry) => entry.status === "pending" && joinsAs.fits(entry),
    ) ?? null;

  const all = typed.trim()
    ? dedupeEmails([...emails, ...splitAddresses(typed)])
    : emails;
  const bad = all.filter((email) => !isInviteEmail(email));
  const unmet =
    all.length === 0
      ? WORDS.addAddressFirst
      : joinsAs.primary === undefined
        ? WORDS.pickRoleFirst
        : bad.length === 1
        ? WORDS.notAnAddress
        : bad.length > 1
          ? WORDS.notAddresses(bad.length)
          : all.length > MAX_INVITE_EMAILS
            ? WORDS.tooManyAddresses(MAX_INVITE_EMAILS)
            : null;

  const take = (words: string) => {
    const parts = splitAddresses(words);
    if (parts.length === 0) return;
    // Kept whole, never cut: past the cap Send waits and says so.
    setEmails((current) => dedupeEmails([...current, ...parts]));
  };
  const reset = () => {
    setEmails([]);
    setTyped("");
    joinsAs.reset();
  };

  return {
    emails,
    typed,
    setTyped,
    take,
    /** Takes what is typed as addresses, and empties the line. */
    takeTyped: () => {
      if (!typed.trim()) return;
      take(typed);
      setTyped("");
    },
    remove: (email: string) =>
      setEmails((current) => current.filter((each) => each !== email)),
    dropLast: () => setEmails((current) => current.slice(0, -1)),
    /** Whether an address is one an invite can go to. */
    wrong: (email: string) => !isInviteEmail(email),
    unmet,
    /** What Send waits for that is worth saying: an unfinished address, or too many. */
    loud: bad.length > 0 || all.length > MAX_INVITE_EMAILS ? unmet : null,
    sendLabel: WORDS.send(bad.length === 0 ? all.length : 0),
    changed: emails.length > 0 || typed.trim().length > 0,
    reset,
    roles,
    joinsAs,
    link,
    linkLine: link
      ? WORDS.linkLine(joinsAs.summary, chapterLinkExpiryLabel(link))
      : null,
    sending: sending.isPending,
    /** Sends the invites; `done` hears the toast's line, `failed` the error. */
    send: (done: (line: string) => void, failed: (error: unknown) => void) => {
      if (unmet) return;
      sending.mutate(
        {
          role: joinsAs.primary,
          extraRoles: joinsAs.extraRoles,
          emails: all,
        },
        {
          onSuccess: (answer) => {
            const missed = answer.failed.length;
            const made = all.length - missed;
            done(
              missed > 0
                ? `${WORDS.sent(made)}. ${WORDS.someNotSent(missed)}`
                : WORDS.sent(made),
            );
            reset();
          },
          onError: failed,
        },
      );
    },
    makingLink: making.isPending,
    /** What Make a link waits for: a role to make it at. */
    linkUnmet: joinsAs.primary === undefined ? WORDS.pickRoleFirst : null,
    /**
     * Makes the link for exactly these roles. A link for any other set of
     * roles keeps working (#8315), so this never stops one already shared.
     */
    makeLink: (failed: (error: unknown) => void) => {
      if (joinsAs.primary === undefined) return;
      making.mutate(
        { role: joinsAs.primary, extraRoles: joinsAs.extraRoles },
        { onError: failed },
      );
    },
  };
}
