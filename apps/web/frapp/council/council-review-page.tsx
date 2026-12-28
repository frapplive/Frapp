"use client";

import type { ReactNode } from "react";
import { codeOf, statusOf } from "@repo/api-sdk";
import { failureLine } from "@repo/hooks/error-copy";
import {
  useCouncilReview,
  useDecideCouncilReview,
  type CouncilReview,
} from "@repo/hooks/use-council-review";
import {
  chapterInviteCount,
  COUNCIL_REVIEW_NO_EMAIL_CODE,
  COUNCIL_REVIEW_OWN_COUNCIL_CODE,
  COUNCIL_REVIEW_PATH,
  COUNCIL_REVIEW_WORDS as WORDS,
  councilReferenceHref,
  councilStarterLine,
  meetingWhenLabel,
} from "@repo/validation";
import {
  keepTokenForReturn,
  useReturnedToken,
} from "../recruitment/public/fragment-token";
import { SignInHere } from "../start/sign-in-here";
import { useStartSession } from "../start/use-start-session";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { Button } from "@repo/ui/web/button";
import { pressAttributes } from "@repo/ui/web/press-name";
import { Group } from "@repo/ui/web/group";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonLine } from "@repo/ui/web/skeleton";
import { Symbol } from "@repo/ui/web/symbol";
import { errorToast } from "@repo/ui/web/toast";
import { Window } from "../ui/window";
import { Heading } from "./heading";

/** Where the link's token waits while a sign-in leaves the page and comes back. */
const RETURN_KEY = "frapp.council-review.return";

/**
 * The Frapp team's check of a new council (#8756), at
 * `/council-review#<token>` from the email about it: who started it, the
 * school address they proved, what to check it by, and the school's other
 * councils, over Approve and Ask for more. The way GitHub and Slack ask an
 * owner to approve an app: the facts, then the two answers, on one page.
 *
 * Signing in is asked for here, since the token rides the fragment and a
 * trip to sign-in would drop it; who answered is on record.
 */
export function CouncilReviewPage() {
  const token = useReturnedToken(RETURN_KEY);
  const session = useStartSession();

  if (token === undefined || session.state === "checking") {
    return (
      <Frame>
        <Reading />
      </Frame>
    );
  }
  if (token === null) {
    return (
      <Frame>
        <LinkGone />
      </Frame>
    );
  }
  if (session.state === "failed") {
    return (
      <Frame>
        <ErrorCard onRetry={session.recheck} />
      </Frame>
    );
  }
  if (session.state === "signed-out") {
    return (
      <SignInHere
        title={WORDS.title}
        line={WORDS.signInLine}
        path={COUNCIL_REVIEW_PATH}
        onStart={() => keepTokenForReturn(RETURN_KEY, token)}
        onSignedIn={session.recheck}
      />
    );
  }
  return (
    <Frame>
      <Review key={token} token={token} />
    </Frame>
  );
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <Window>
      <main
        aria-label={WORDS.title}
        className="fr:relative fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:items-center fr:overflow-y-auto fr:py-12"
      >
        <div className="fr:my-auto fr:flex fr:w-dialog-wide fr:max-w-full fr:shrink-0 fr:flex-col fr:gap-5">
          {children}
        </div>
      </main>
    </Window>
  );
}

function Reading() {
  return (
    <Skeleton label={WORDS.title} className="fr:flex fr:flex-col fr:gap-3">
      <SkeletonLine width="medium" />
      <SkeletonLine width="long" size="meta" />
      <SkeletonLine width="full" />
      <SkeletonLine width="full" />
    </Skeleton>
  );
}

/** Nothing to answer here, and why: the link is dead, or it's their council. */
function Refused({ title, line }: { title: string; line: string }) {
  return <Heading eyebrow={WORDS.team} title={title} line={line} />;
}

function LinkGone() {
  return <Refused title={WORDS.goneTitle} line={WORDS.goneLine} />;
}

function Review({ token }: { token: string }) {
  const review = useCouncilReview(token, { enabled: true });
  if (review.isPending) return <Reading />;
  if (!review.data) {
    if (codeOf(review.error) === COUNCIL_REVIEW_OWN_COUNCIL_CODE) {
      return <Refused title={WORDS.ownTitle} line={WORDS.ownLine} />;
    }
    return statusOf(review.error) === 404 ? (
      <LinkGone />
    ) : (
      <ErrorCard
        error={review.error}
        retrying={review.isFetching}
        onRetry={() => void review.refetch()}
      />
    );
  }
  return <Facts token={token} review={review.data} />;
}

function Facts({ token, review }: { token: string; review: CouncilReview }) {
  const decide = useDecideCouncilReview(token);
  const answer = (decision: "approve" | "ask") =>
    decide.mutate(decision, {
      onError: (error) =>
        errorToast({
          line:
            codeOf(error) === COUNCIL_REVIEW_NO_EMAIL_CODE
              ? WORDS.noEmail
              : failureLine(error, WORDS.failed),
          track: "council-review-page: not saved",
        }),
    });
  const others = review.other_councils
    .map((other) =>
      other.approved ? other.name : `${other.name} (${WORDS.pending})`,
    )
    .join(", ");
  const facts: [string, ReactNode][] = [
    [
      WORDS.startedBy,
      councilStarterLine(review.started_by_name, review.started_title),
    ],
    [
      WORDS.schoolEmail,
      review.started_by_email && (
        <Reference track={WORDS.schoolEmail} text={review.started_by_email} />
      ),
    ],
    [WORDS.addsDomain, review.adds_domain],
    [
      WORDS.toCheck,
      review.reference && (
        <Reference track={WORDS.toCheck} text={review.reference} />
      ),
    ],
    [
      WORDS.sentSince,
      review.proof && <Reference track={WORDS.sentSince} text={review.proof} />,
    ],
    [WORDS.otherCouncils, others || WORDS.none],
    [WORDS.chapters, String(review.chapters_on_frapp)],
    [
      WORDS.waiting,
      review.status !== "approved" && review.invites_waiting > 0
        ? chapterInviteCount(review.invites_waiting)
        : null,
    ],
  ];
  const settled = review.status !== "waiting";
  return (
    <>
      <Heading
        eyebrow={WORDS.team}
        title={review.council_name}
        line={`${review.school_name} · ${WORDS.started(meetingWhenLabel(review.started_at))}`}
      />
      <Group>
        {facts.map(([label, value]) =>
          value ? (
            <div
              key={label}
              role="listitem"
              className="fr:flex fr:min-h-row-compact fr:items-baseline fr:gap-4 fr:border-t fr:border-line fr:px-control-inset fr:py-2.5 fr:first:border-t-0"
            >
              <span className="fr:w-1/3 fr:shrink-0 fr:text-meta fr:text-text-muted">
                {label}
              </span>
              <span className="fr:min-w-0 fr:flex-1 fr:wrap-anywhere fr:text-body fr:text-text">
                {value}
              </span>
            </div>
          ) : null,
        )}
      </Group>
      {settled ? (
        <p
          role="status"
          className="fr:m-0 fr:flex fr:items-center fr:gap-2 fr:text-body"
        >
          {review.status === "approved" ? (
            <Symbol name="done" size="regular" className="fr:text-ok" />
          ) : (
            <Symbol name="waiting" size="regular" className="fr:text-warn" />
          )}
          <span>
            {review.status === "approved" ? WORDS.approved : WORDS.asked}
            {review.decided_by_name
              ? ` ${WORDS.by(review.decided_by_name)}`
              : ""}
            {review.decided_at
              ? ` · ${meetingWhenLabel(review.decided_at)}`
              : ""}
          </span>
        </p>
      ) : null}
      {review.status === "approved" ? null : (
        <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2">
          <Button
            label={WORDS.approve}
            variant="main"
            pending={decide.isPending && decide.variables === "approve"}
            disabled={decide.isPending}
            onClick={() => answer("approve")}
          />
          {review.status === "waiting" ? (
            <Button
              label={WORDS.ask}
              pending={decide.isPending && decide.variables === "ask"}
              disabled={decide.isPending}
              onClick={() => answer("ask")}
            />
          ) : null}
        </div>
      )}
    </>
  );
}

/**
 * What there is to check a council by, a link when it is one
 * (`councilReferenceHref`). Its press is recorded by its row's label.
 */
function Reference({ track, text }: { track: string; text: string }) {
  const href = councilReferenceHref(text);
  if (!href) return text;
  return (
    <a
      {...pressAttributes(track)}
      href={href}
      {...(href.startsWith("mailto:")
        ? null
        : { target: "_blank", rel: "noopener noreferrer nofollow" })}
      className={`fr:text-text fr:underline fr:underline-offset-4 ${FOCUS_CLASS}`}
    >
      {text}
    </a>
  );
}
