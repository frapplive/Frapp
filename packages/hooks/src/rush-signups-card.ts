"use client";

import { useEffect, useRef } from "react";
import { formatPastDayHeading, parseBareDateLocalNoon } from "@repo/formatting";
import type { RushSignupsCardPayload } from "@repo/validation";
import { errorCopy } from "./error-copy";
import { RUSH_LIST_WORDS, rushGiveToChoices } from "./rush-list";
import { rushPipelineAccess, type RushPipelineAccess } from "./rush-pipeline";
import { RUSH_SIGNUPS_WORDS, rushSignupsNewestFirst } from "./rush-signups";
import {
  RUSH_FIELD_WORDS,
  rushMayBeDuplicate,
  rushOwnerProblem,
} from "./rush-work";
import { useShownRows } from "./shown-rows";
import { useMemberDisplayNames } from "./use-members";
import { useNowSelect } from "./use-now";
import {
  useRushPipeline,
  useSetRushOwner,
  type RushPipelineCandidate,
} from "./use-rush-pipeline";
import { useMyPermissions, useViewerUserId } from "./use-user";

/**
 * The day's sign-ups card in the recruitment channel (#5985,
 * `spec/behavior/ifc-recruitment.md` § What a submission does, 5), for web
 * and the phone: which prospects it lists, what each row says, and who may
 * claim one. The message names a day and nobody; the rows are the reader's
 * own recruitment read.
 */

/** How many of the day's sign-ups show before Show all. */
export const RUSH_SIGNUPS_CARD_SHOWN = 4;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * "Sign-ups today", "Sign-ups yesterday", "Sign-ups Friday" within the week,
 * then "Sign-ups Saturday, December 12". Counted from the card's own day,
 * not this device's, so a reader in another time zone reads the same words.
 */
export function rushSignupsCardTitle(
  payload: Pick<RushSignupsCardPayload, "day" | "ends_at">,
  nowMs: number,
): string {
  const day = parseBareDateLocalNoon(payload.day);
  if (!day) return RUSH_SIGNUPS_WORDS.cardTitle(null);
  const since = nowMs - Date.parse(payload.ends_at);
  const asOf = new Date(day);
  if (since >= 0) asOf.setDate(asOf.getDate() + 1 + Math.floor(since / DAY_MS));
  return RUSH_SIGNUPS_WORDS.cardTitle(formatPastDayHeading(day, asOf));
}

/** Who signed up on the form inside the card's day, newest first. */
export function rushSignupsOnCard(
  candidates: readonly RushPipelineCandidate[],
  payload: Pick<RushSignupsCardPayload, "starts_at" | "ends_at">,
): RushPipelineCandidate[] {
  const from = Date.parse(payload.starts_at);
  const to = Date.parse(payload.ends_at);
  return rushSignupsNewestFirst(candidates, (at) => {
    const when = Date.parse(at);
    return when >= from && when < to;
  });
}

/** "2029 · Referred by Trevor Nakamura", or as much of it as they gave. */
export function rushSignupLine(
  candidate: Pick<RushPipelineCandidate, "sign_up">,
): string {
  const { class_year: year, referrer_name: referrer } = candidate.sign_up ?? {};
  return [
    year ? String(year) : null,
    referrer ? RUSH_SIGNUPS_WORDS.referredBy(referrer) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Whether the viewer may claim this prospect: nobody has them and the owner
 * rule offers the viewer (`rushGiveToChoices`, `rush.md` § Contacts, owner
 * and follow-ups). Not once their recruitment is over.
 */
export function canClaimRushSignup(
  candidate: RushPipelineCandidate,
  access: Pick<RushPipelineAccess, "add" | "manage">,
  viewerId: string | null,
): boolean {
  if (!viewerId || candidate.owner_id || candidate.closed_reason) return false;
  return rushGiveToChoices(
    candidate,
    [{ user_id: viewerId, display_name: "" }],
    access,
    viewerId,
  ).some((choice) => choice.ownerId === viewerId);
}

/** One row of the card. */
export type RushSignupsCardRow = {
  id: string;
  name: string;
  /** Class and referrer, or empty when they gave neither. */
  line: string;
  /** Someone else on the list may be them. */
  duplicate: boolean;
  /** Who has them. */
  owner: {
    name: string;
    src: string | null;
    tint: { fill: string; text: string } | null;
  } | null;
  /** Claims them for the viewer, or `null` where the viewer can't. */
  claim: (() => void) | null;
};

export type RushSignupsCardView = {
  title: string;
} & (
  | {
      /**
       * `hidden`: the viewer can't see prospects, or Recruitment is off. The
       * card is then its title alone.
       */
      state: "hidden" | "loading";
    }
  | { state: "failed"; retry: () => void; retrying: boolean }
  | {
      state: "ready";
      count: number;
      rows: RushSignupsCardRow[];
      /** Show all N, or Show fewer; `null` when they all fit. */
      more: { label: string; toggle: () => void } | null;
    }
);

/** The card as this viewer reads it now. */
export function useRushSignupsCard(
  payload: RushSignupsCardPayload,
  options: {
    /** Recruitment is known to be off (`useChapterModules`). */
    recruitmentOff: boolean;
    /** A claim the server refused, in words. */
    onRefused: (line: string) => void;
  },
): RushSignupsCardView {
  const { recruitmentOff, onRefused } = options;
  const viewerId = useViewerUserId();
  const permissions = useMyPermissions();
  const access = rushPipelineAccess(permissions.data?.permissions);
  const readable = access.view && !recruitmentOff;
  const pipeline = useRushPipeline({ enabled: readable });
  const setOwner = useSetRushOwner();
  const faces = useMemberDisplayNames();
  const title = useNowSelect((nowMs) => rushSignupsCardTitle(payload, nowMs));

  // Someone signed up after the list in hand was read: read it again, once
  // for each time the message moves. A move seen here always reads again, so
  // a device whose clock runs ahead of the server's misses none.
  const newestAt = payload.newest_at;
  const seenNewest = useRef(newestAt);
  const { dataUpdatedAt, refetch } = pipeline;
  useEffect(() => {
    if (!readable) return;
    const moved = seenNewest.current !== newestAt;
    seenNewest.current = newestAt;
    const behind = dataUpdatedAt > 0 && dataUpdatedAt < Date.parse(newestAt);
    // Several days' cards on screen share one read, unless this one moved.
    if (moved || behind) void refetch({ cancelRefetch: moved });
    // Not `dataUpdatedAt`: a clock behind the server's would read forever.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newestAt, readable]);

  const signups = pipeline.data
    ? rushSignupsOnCard(pipeline.data.candidates, payload)
    : [];
  const list = useShownRows(
    signups,
    RUSH_SIGNUPS_CARD_SHOWN,
    RUSH_SIGNUPS_WORDS,
  );

  if (permissions.data ? !readable : recruitmentOff) {
    return { title, state: "hidden" };
  }
  if (!pipeline.data) {
    const failed = permissions.data ? pipeline : permissions;
    if (!failed.isError) return { title, state: "loading" };
    return {
      title,
      state: "failed",
      retry: () => void failed.refetch(),
      retrying: failed.isFetching,
    };
  }

  const claim = (candidate: RushPipelineCandidate, viewer: string) => () =>
    // `mutateAsync`, so each of two quick claims says its own refusal: a
    // callback passed to `mutate` runs for the last call only.
    void setOwner
      .mutateAsync({
        candidateId: candidate.id,
        ownerId: viewer,
        ownerName: faces.nameFor(viewer),
      })
      .catch((error: unknown) =>
        onRefused(
          `${RUSH_LIST_WORDS.giveFailed(candidate.display_name)}. ${
            rushOwnerProblem(error) ?? errorCopy(error)
          }`,
        ),
      );

  return {
    title,
    state: "ready",
    count: signups.length,
    rows: list.visible.map((candidate) => ({
      id: candidate.id,
      name: candidate.display_name,
      line: rushSignupLine(candidate),
      duplicate: rushMayBeDuplicate(candidate),
      owner: candidate.owner_id
        ? {
            name: candidate.owner_name ?? RUSH_FIELD_WORDS.formerMember,
            src: faces.avatarFor(candidate.owner_id),
            tint: faces.avatarTintFor(candidate.owner_id),
          }
        : null,
      claim:
        viewerId && canClaimRushSignup(candidate, access, viewerId)
          ? claim(candidate, viewerId)
          : null,
    })),
    more: list.cuts ? { label: list.label, toggle: list.toggle } : null,
  };
}
