import { useState } from "react";
import { formatDay } from "@repo/formatting";
import {
  CHAPTER_AFFILIATIONS_COPY as COPY,
  COUNCIL_HOME_COPY,
  COUNCIL_INVITE_WORDS,
  COUNCIL_REQUEST_WORDS,
  COUNCIL_PROFILES,
  can,
  councilLinkLabel,
  type CouncilLinkDecision,
  type SchoolLinkDecision,
} from "@repo/validation";
import {
  useChapterAffiliations,
  useDecideChapterCouncil,
  useDecideChapterSchool,
  useLinkChapterSchool,
  type ChapterAffiliations,
  type ChapterCouncilRow,
} from "./use-council-chapters";
import {
  useAffiliationStepRunner,
  useCouncilAnswer,
  useCouncilAsk,
} from "./council-joining";
import { useChatOnly } from "./chapter-gates";
import { useMyPermissions } from "./use-user";
import type { Notice, Tell } from "./use-failure-line";

/**
 * A chapter's School and council (#5974, #7712; `school-layer.md` § 2.4) in
 * the new Settings: Chapter profile › School and council, on web
 * (`apps/web/frapp/settings/chapter-profile-affiliations.tsx`) and the phone
 * (`apps/mobile/frapp/settings/chapter-profile-affiliations.tsx`). Today's
 * page (`apps/web/components/affiliations/school-and-council-page.tsx`) with
 * its rules: the school first, since every council link rides on it; the
 * councils at a confirmed school, suggested ones first. The read is
 * `GET /v1/chapter/affiliations` (`chapter-config:view`), every step its
 * write route's `chapter-config:manage`.
 */

/**
 * The step a council row offers, from its link: no link (or a declined or
 * ended one) asks to join, the chapter's own request can be cancelled, the
 * council's invitation is answered, and a membership or a suspension is
 * left.
 */
export type CouncilRowStep = "ask" | "cancel" | "answer" | "leave";

export function councilRowStep(row: ChapterCouncilRow): CouncilRowStep {
  const link = row.link;
  if (!link || link.status === "declined" || link.status === "ended") {
    return "ask";
  }
  if (link.status === "proposed") {
    return link.proposed_by_side === "chapter" ? "cancel" : "answer";
  }
  return "leave";
}

/**
 * The page's two lists: the school links that stand (proposed or active),
 * whether one is confirmed, and the councils, suggested ones first, then by
 * name.
 */
export function schoolAndCouncilLists(data: ChapterAffiliations | undefined): {
  schools: ChapterAffiliations["schools"];
  activeSchool: boolean;
  councils: ChapterCouncilRow[];
  /** In an approved council, which reads who the chapter's officers are. */
  joined: boolean;
} {
  const schools = (data?.schools ?? []).filter(
    (link) => link.status === "proposed" || link.status === "active",
  );
  return {
    schools,
    activeSchool: schools.some((link) => link.status === "active"),
    councils: [...(data?.councils ?? [])].sort(
      (a, b) =>
        Number(b.offered) - Number(a.offered) ||
        a.council.name.localeCompare(b.council.name),
    ),
    joined: (data?.councils ?? []).some(
      (row) => row.link?.status === "accepted" && row.council.verified,
    ),
  };
}

/** Where a council's link stands: a waiting one says the day it was asked. */
function councilRowStanding(row: ChapterCouncilRow, now: Date): string | null {
  const { link } = row;
  if (!link || councilRowStep(row) === "ask") return null;
  const day = link.status === "proposed" && formatDay(link.created_at, now);
  if (!day) return councilLinkLabel(link.status, link.proposed_by_side);
  return link.proposed_by_side === "chapter"
    ? COUNCIL_REQUEST_WORDS.asked(day)
    : COUNCIL_INVITE_WORDS.invited(day, null);
}

/**
 * What a council row says under its name: what the council is (its type, and
 * pending approval while there is no link, beside whose day it would read as
 * the link's), then where its link stands. The phone gives each its own
 * line, since beside a button one line cuts the day off; web joins them
 * (`councilRowMeta`).
 */
export function councilRowLines(
  row: ChapterCouncilRow,
  now: Date = new Date(),
): string[] {
  const standing = councilRowStanding(row, now);
  const type =
    row.council.council_type &&
    COUNCIL_PROFILES[row.council.council_type].label;
  const about = [
    // Most councils are named for their type, so it isn't said twice.
    type === row.council.name ? null : type,
    row.council.verified || standing ? null : COUNCIL_HOME_COPY.pending,
  ]
    .filter(Boolean)
    .join(" · ");
  return [about, standing].filter((line): line is string => Boolean(line));
}

/** `councilRowLines` on one line. */
export function councilRowMeta(row: ChapterCouncilRow, now?: Date): string {
  return councilRowLines(row, now).join(" · ");
}

/** A step asked first: unlink the school, or leave a council. */
export type AffiliationAsking =
  | { kind: "unlink"; linkId: string; name: string }
  | { kind: "leave"; linkId: string; name: string };

/** The asked step's question, line and button. */
export function affiliationAskingWords(asking: AffiliationAsking): {
  title: string;
  line?: string;
  confirm: string;
} {
  return asking.kind === "unlink"
    ? {
        title: COPY.unlinkTitle(asking.name),
        line: COPY.unlinkBody(asking.name),
        confirm: COPY.leaveSchool,
      }
    : {
        title: COPY.leaveTitle(asking.name),
        confirm: COPY.leave,
      };
}

/**
 * The page's read, its access and its steps. `say` hears a failed step's
 * words (the screen's toast) and `notify` an invite's answer. One step runs
 * at a time per row (`isBusy`).
 */
export function useSchoolAndCouncil(
  say: Tell,
  notify: (notice: Notice) => void,
) {
  const granted = useMyPermissions().data?.permissions as string[] | undefined;
  const reads = can("chapter-config:view", granted ?? []);
  const answers = can("chapter-config:manage", granted ?? []);
  // A chat only chapter still answers, cancels and leaves a council; the
  // rest of the page is read only (#8877).
  const manages = !useChatOnly() && answers;
  const query = useChapterAffiliations({ enabled: reads });
  const linkSchool = useLinkChapterSchool();
  const decideSchool = useDecideChapterSchool();
  const decideCouncil = useDecideChapterCouncil();
  const runner = useAffiliationStepRunner(say);
  const { isBusy } = runner;
  const answer = useCouncilAnswer(notify);
  const [asking, setAsking] = useState<AffiliationAsking | null>(null);
  const run = (key: string, step: () => Promise<unknown>) =>
    runner.run(key, step, COPY.actionFailed);
  const join = useCouncilAsk({ enabled: manages, run, tell: say });

  const school = (linkId: string, status: SchoolLinkDecision) =>
    run(linkId, () => decideSchool.mutateAsync({ linkId, status }));
  const council = (linkId: string, status: CouncilLinkDecision) =>
    run(linkId, () => decideCouncil.mutateAsync({ linkId, status }));

  return {
    /** Permissions read: false until the viewer's keys are known. */
    known: granted !== undefined,
    reads,
    manages,
    answers,
    query,
    lists: schoolAndCouncilLists(query.data),
    /** Whether the step keyed by this link (or `link-school`) is on its way. */
    isBusy,
    asking,
    ask: setAsking,
    /** Runs the step asked, once confirmed. */
    confirm: () => {
      if (!asking) return;
      const step = asking;
      setAsking(null);
      void (step.kind === "unlink"
        ? school(step.linkId, "ended")
        : council(step.linkId, "ended"));
    },
    pickSchool: (schoolId: string) =>
      void run("link-school", () => linkSchool.mutateAsync(schoolId)),
    confirmSchool: (linkId: string) => void school(linkId, "active"),
    notOurSchool: (linkId: string) => void school(linkId, "declined"),
    /** Asking to join a council, from its row to the request sent. */
    join,
    cancelRequest: (linkId: string) => void council(linkId, "ended"),
    /** An invite's question, the one Needs you opens. */
    answer,
    openInvite: ({ council: { name, recruits }, link }: ChapterCouncilRow) => {
      if (!link) return;
      answer.open({
        kind: "council",
        linkId: link.id,
        askedAt: link.created_at,
        askedBy: link.asked_by,
        councilName: name,
        recruits,
      });
    },
    /** Whether a council row's step is on its way. */
    councilBusy: (row: ChapterCouncilRow) =>
      isBusy(row.council.id) ||
      (row.link != null &&
        (isBusy(row.link.id) || answer.isAnswering(row.link.id))),
  };
}
