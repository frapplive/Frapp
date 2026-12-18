/**
 * Who may see a page of the app, as one rule both apps read.
 *
 * Every signed-in page sits behind the same questions: is this account in a
 * chapter, has it agreed to the current Terms, do its roles grant anything,
 * has it finished joining. Web's current shell asks them from four components
 * that each redirect on their own, and the phone asks three of them from its
 * root; the new Frapp (`spec/ui/cutover.md`) cannot import either, so the
 * rules live here and each tree draws its own answer.
 *
 * The rules are the ones those gates already ran. What differs is the order
 * of trust: the current web shell draws the page and redirects once a read
 * answers; a caller of `resolveAppGate` gets `hold` until every read it
 * depends on has answered, so a tree that draws only on `open` never shows a
 * page to an account that must not see one (#6447).
 */

/** A membership row, as far as the gate reads it. */
export type AppGateMembership = {
  chapter_id: string;
  has_completed_onboarding?: boolean;
};

export type AppGateVerdict =
  /** A read has not answered yet. Draw nothing of the app. */
  | "hold"
  /** A read failed with nothing to go on. Say so and offer to try again. */
  | "failed"
  /** In no chapter: joining or founding one comes first. */
  | "no-chapter"
  /** The current Terms are not agreed to. */
  | "terms"
  /** In several chapters with none chosen: pick the one to open. */
  | "choose-chapter"
  /** The member's roles grant nothing in their only chapter. */
  | "no-access"
  /** Joined, but "How the chapter sees you" was never finished. */
  | "welcome"
  /**
   * Joined and set up, but the member has never confirmed a real first and
   * last name (#8209): Your room once, filled in (`owesRealName`).
   */
  | "real-name"
  /**
   * A member back on a phone or browser that has never held this account
   * (Cutover 4.6, #6564): Welcome back before the app (`welcome-back.ts`).
   */
  | "welcome-back"
  /** This space (a council's, or a chapter's) does not serve this page. */
  | "elsewhere"
  | "open";

/** One read the gate depends on: its answer, or that it failed without one. */
export type AppGateRead<T> = {
  /** The answer, kept through a later refetch that fails. */
  data: T | undefined;
  /** The read is in error. With `data` still held, the answer stands. */
  failed: boolean;
};

export type AppGateInput = {
  memberships: AppGateRead<readonly AppGateMembership[]>;
  /** The chapter the app is showing, once one is chosen. */
  activeChapterId: string | null;
  /**
   * The chosen chapter is still on its way: the store has not read what it
   * kept, or the member's only chapter is being opened for them. Holds
   * instead of asking them to choose.
   */
  chapterSettling?: boolean;
  legal: AppGateRead<{ required: boolean }>;
  /** The member's permissions in the active chapter. */
  permissions: AppGateRead<readonly string[]>;
  /**
   * An officer is looking at the app as one of its roles. The permissions
   * read then answers for that role, which may hold nothing, so the
   * no-access rule waits until the preview ends.
   */
  previewingRole?: boolean;
  /** The page asked for is one the welcome rule leaves alone. */
  welcomeQuiet?: boolean;
  /** The page asked for is one this space does not serve. */
  outsideSpace?: boolean;
  /**
   * Welcome back on a new device (`welcomeBackDecision`): `deciding` holds
   * (never past `WELCOME_BACK_WAIT_MS`: `useWelcomeBackDecision` then answers
   * `not-due`), `due` shows it. Left out, it never shows.
   */
  welcomeBack?: "deciding" | "due" | "not-due";
  /**
   * Whether the account still owes its real first and last name
   * (`owesRealName` on `GET /v1/users/me`, #8209). Holds until the read
   * answers; a failed read sends no one back. Left out, it never asks.
   */
  realNameOwed?: AppGateRead<boolean>;
};

/**
 * Whether a member is locked out of the app: their roles grant nothing in
 * their only chapter (#3236).
 *
 * It holds only on an answer. While the permission read is loading or
 * disabled (no active chapter yet) there is no list, and a failed read with
 * nothing cached has none either, so neither is mistaken for "no
 * permissions". A failed refetch keeps the last answer, which is still the
 * member's.
 *
 * Only for a member of exactly one chapter: the no-access page has no chapter
 * switcher, so a member of another chapter would be stranded there, and the
 * shell they already have is where they switch.
 */
export function isLockedOutOfChapter(
  permissions: readonly string[] | null | undefined,
  membershipCount: number,
): boolean {
  return (
    Array.isArray(permissions) &&
    permissions.length === 0 &&
    membershipCount === 1
  );
}

/**
 * The membership the welcome rule reads: the active chapter's, or the only
 * one while no chapter is chosen yet. With several and none chosen there is
 * no telling which, so none.
 */
export function onboardingMembership<T extends AppGateMembership>(
  memberships: readonly T[],
  activeChapterId: string | null,
): T | null {
  if (activeChapterId) {
    return (
      memberships.find((row) => row.chapter_id === activeChapterId) ?? null
    );
  }
  return memberships.length === 1 ? (memberships[0] ?? null) : null;
}

/** Whether that membership still owes "How the chapter sees you" (#5627). */
export function owesWelcome(
  memberships: readonly AppGateMembership[],
  activeChapterId: string | null,
): boolean {
  return (
    onboardingMembership(memberships, activeChapterId)
      ?.has_completed_onboarding === false
  );
}

/** Whether `pathname` is `route` or a page under it. */
export function isUnderRoute(pathname: string, route: string): boolean {
  return pathname === route || pathname.startsWith(`${route}/`);
}

/**
 * Whether a space serves a page. A council's space serves only the routes on
 * its list (#5933): every other page reads a chapter route that refuses a
 * council. A chapter's serves everything but the routes only a council has
 * (#5974). Until the space's kind is known, nothing is refused.
 */
export function isOutsideSpace({
  kind,
  pathname,
  councilRoutes,
  councilOnlyRoutes,
}: {
  kind: "chapter" | "council" | undefined;
  pathname: string | null;
  councilRoutes: readonly string[];
  councilOnlyRoutes: readonly string[];
}): boolean {
  if (!kind || !pathname) return false;
  if (kind === "council") {
    return !councilRoutes.some((route) => isUnderRoute(pathname, route));
  }
  return councilOnlyRoutes.some((route) => isUnderRoute(pathname, route));
}

/**
 * The gate's one answer. The order is the order the questions depend on each
 * other: a chapter before its Terms (only a member is asked), the Terms
 * before anything a member reads, which chapter before anything read about
 * one, access before the welcome a locked-out member could never finish,
 * joining's welcome before the real-name question it already asks, both
 * before Welcome back on a new device, and the page's own space last.
 */
export function resolveAppGate(input: AppGateInput): AppGateVerdict {
  const { memberships, legal, permissions, activeChapterId } = input;

  if (memberships.data === undefined) {
    return memberships.failed ? "failed" : "hold";
  }
  if (memberships.data.length === 0) return "no-chapter";

  if (legal.data === undefined) return legal.failed ? "failed" : "hold";
  if (legal.data.required) return "terms";

  // Everything below is about one chapter, and its reads are off until one
  // is chosen, so without one they would never answer.
  if (!activeChapterId) {
    return input.chapterSettling ? "hold" : "choose-chapter";
  }

  if (permissions.data === undefined) {
    return permissions.failed ? "failed" : "hold";
  }
  if (
    !input.previewingRole &&
    isLockedOutOfChapter(permissions.data, memberships.data.length)
  ) {
    return "no-access";
  }

  if (!input.welcomeQuiet && owesWelcome(memberships.data, activeChapterId)) {
    return "welcome";
  }

  // A member who joined before setup asked for a real name answers it once
  // (#8209), on the same Your room, before anything else of the app.
  const realName = input.realNameOwed;
  if (!input.welcomeQuiet && realName) {
    if (realName.data === undefined && !realName.failed) return "hold";
    if (realName.data === true) return "real-name";
  }

  // Welcome back comes after joining's welcome (a brand-new member gets
  // that one, never both) and after the chapter is chosen, so a member of
  // two chapters picks one first.
  if (!input.welcomeQuiet && input.welcomeBack === "deciding") return "hold";
  if (!input.welcomeQuiet && input.welcomeBack === "due") {
    return "welcome-back";
  }

  return input.outsideSpace ? "elsewhere" : "open";
}
