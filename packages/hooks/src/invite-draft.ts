import { useMemo, useState } from "react";
import {
  dedupeEmails,
  isInviteEmail,
  MAX_INVITE_EMAILS,
  splitAddresses,
} from "@repo/validation";
import { DIRECTORY_WORDS as WORDS } from "./directory-page";
import {
  NO_ROLE_LABEL,
  useInviteRoleChoices,
  type InviteRoleChoice,
} from "./invite-role-choices";
import {
  RUSH_INVITE_ONE_ADDRESS,
  rushInviteLinkLine,
  type RushInviteProspect,
} from "./rush-invite";
import { useInviteLink, useInviteLinks } from "./use-invite-link";
import { chapterLinkExpiryLabel, useEmailInvites } from "./use-invites";

/** The roles the invite sheet offers, as `useInviteRoleChoices` reads them. */
type Roles = Pick<
  ReturnType<typeof useInviteRoleChoices>,
  "defaultRole" | "everyone" | "bases" | "extras"
>;

/** What is wrong with a list of addresses, or null. A prospect's takes one. */
function addressProblem(
  addresses: readonly string[],
  forProspect: boolean,
): string | null {
  const wrong = addresses.filter((email) => !isInviteEmail(email)).length;
  if (wrong > 0) {
    return wrong === 1 ? WORDS.notAnAddress : WORDS.notAddresses(wrong);
  }
  if (forProspect && addresses.length > 1) return RUSH_INVITE_ONE_ADDRESS;
  return addresses.length > MAX_INVITE_EMAILS
    ? WORDS.tooManyAddresses(MAX_INVITE_EMAILS)
    : null;
}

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
 * - `summary` is what the row says: "Alumni, Social Chair", or "No role".
 */
export function useInviteJoinsAs(
  roles: Roles,
  /** Where it starts instead of the default role: a prospect's new-member role. */
  startOn: string | null = null,
) {
  const [chosen, setChosen] = useState<Pick_ | null>(null);
  const start = useMemo((): Pick_ => {
    const named = startOn ?? roles.defaultRole ?? null;
    if (has(roles.bases, named)) return { base: named, extras: [] };
    if (named !== null && has(roles.extras, named)) {
      return { base: null, extras: [named] };
    }
    return { base: null, extras: [] };
  }, [startOn, roles.defaultRole, roles.bases, roles.extras]);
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
  };
}

/**
 * The invite sheet's state on web and the phone alike (#8315): the
 * addresses typed so far, what Send waits for, the roles a new member joins
 * with, and the chapter link that grants those same roles. Each platform
 * draws it and says the outcome its own way.
 *
 * Asked for from a prospect, it opens with their address and the chapter's
 * new-member role, and goes to that one address; its link is a single-use
 * one of theirs, so either way the join marks them.
 */
export function useInviteDraft({
  open,
  prospect,
  copying,
  mint,
  onMakeFailed,
}: {
  open: boolean;
  /** Who it is for, when it was asked for from their page. */
  prospect?: RushInviteProspect;
} & Pick<
  Parameters<typeof useInviteLink>[0],
  "copying" | "mint" | "onMakeFailed"
>) {
  const startEmail = prospect?.email ?? null;
  const start = useMemo(() => (startEmail ? [startEmail] : []), [startEmail]);
  // `null` until the addresses are touched.
  const [edited, setEdited] = useState<string[] | null>(null);
  const emails = edited ?? start;
  const [typed, setTyped] = useState("");
  const roles = useInviteRoleChoices();
  const joinsAs = useInviteJoinsAs(roles, prospect?.role ?? null);
  const sending = useEmailInvites();
  const links = useInviteLinks({ open, prospect });
  const {
    link,
    failed: linkFailed,
    button: linkButton,
  } = useInviteLink({
    open,
    pick:
      joinsAs.primary === undefined
        ? null
        : { role: joinsAs.primary, extraRoles: joinsAs.extraRoles },
    ...links,
    copying,
    mint,
    onMakeFailed,
  });

  const expiry = link ? chapterLinkExpiryLabel(link) : null;

  const all = typed.trim()
    ? dedupeEmails([...emails, ...splitAddresses(typed)])
    : emails;
  const unmet =
    all.length === 0
      ? WORDS.addAddressFirst
      : joinsAs.primary === undefined
        ? WORDS.pickRoleFirst
        : addressProblem(all, prospect !== undefined);

  const take = (words: string) => {
    const parts = splitAddresses(words);
    if (parts.length === 0) return;
    // Kept whole, never cut: past the cap Send waits and says so.
    setEdited((current) => dedupeEmails([...(current ?? start), ...parts]));
  };
  const reset = () => {
    setEdited(null);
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
      setEdited(emails.filter((each) => each !== email)),
    dropLast: () => setEdited(emails.slice(0, -1)),
    /** Whether an address is one an invite can go to. */
    wrong: (email: string) => !isInviteEmail(email),
    unmet,
    /**
     * What is wrong with the addresses taken, said in red under them. The one
     * still being typed is never counted: Send only waits for it (`unmet`).
     */
    loud: addressProblem(emails, prospect !== undefined),
    /**
     * A prospect's invite goes to one address: once it has one, there is
     * nothing left to type.
     */
    takesMore: !(prospect && emails.length > 0 && !typed),
    // An address it opened with isn't the member's own work: taking it off
    // leaves nothing to lose.
    changed:
      emails.some((email) => !start.includes(email)) || typed.trim().length > 0,
    reset,
    roles,
    joinsAs,
    link,
    /**
     * What the link's button is about, beside it: "Works until Wednesday,
     * January 6", or for a prospect's own link "One-time link", with the date
     * once it is made.
     */
    linkLine: prospect ? rushInviteLinkLine(expiry) : expiry,
    /** The same on a line of its own: "The link works until Wednesday, January 6". */
    aboutLink: prospect
      ? rushInviteLinkLine(expiry)
      : expiry && WORDS.aboutLink(expiry),
    sending: sending.isPending,
    /** Sends the invites; `done` hears the toast's line, `failed` the error. */
    send: (done: (line: string) => void, failed: (error: unknown) => void) => {
      if (unmet) return;
      sending.mutate(
        {
          role: joinsAs.primary,
          extraRoles: joinsAs.extraRoles,
          emails: all,
          ...(prospect ? { rushCandidateId: prospect.candidateId } : {}),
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
    /** The link's one button: Copy the link, Make a link, or Try again. */
    linkButton,
    /** The links couldn't be read, so the button offers Try again. */
    linkFailed,
  };
}
