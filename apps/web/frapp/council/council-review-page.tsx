"use client";

import { useEffect, useState, type ReactNode } from "react";
import { statusOf } from "@repo/api-sdk";
import { failureLine } from "@repo/hooks/error-copy";
import {
  useCouncilReview,
  useDecideCouncilReview,
  type CouncilReview,
} from "@repo/hooks/use-council-review";
import {
  chapterInviteCount,
  COUNCIL_REVIEW_PATH,
  COUNCIL_REVIEW_WORDS as WORDS,
  councilReferenceHref,
  councilStarterLine,
  meetingWhenLabel,
} from "@repo/validation";
import { FrappMark, JoinHeading } from "../onboarding/join/join-frame";
import { useJoinSession } from "../onboarding/join/join-session";
import { SignInWays } from "../onboarding/join/sign-in-ways";
import { useFragmentToken } from "../recruitment/public/fragment-token";
import { Button } from "../ui/button";
import { Group } from "../ui/row";
import { ErrorCard, Skeleton, SkeletonLine } from "../ui/states";
import { S } from "../ui/symbol";
import { errorToast } from "../ui/toast";
import { Window } from "../ui/window";

/** Where the link's token waits while a sign-in leaves the page and comes back. */
const RETURN_KEY = "frapp.council-review.return";

function remember(token: string) {
  try {
    window.sessionStorage.setItem(RETURN_KEY, token);
  } catch {
    // Storage refused (a private window): they open the email's link again.
  }
}

function takeRemembered(): string | null {
  try {
    const token = window.sessionStorage.getItem(RETURN_KEY);
    window.sessionStorage.removeItem(RETURN_KEY);
    return token;
  } catch {
    return null;
  }
}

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
  const fragment = useFragmentToken({ drop: false });
  const session = useJoinSession();
  const [token, setToken] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (fragment === undefined) return;
    const remembered = fragment ?? takeRemembered();
    if (!fragment && remembered) {
      window.history.replaceState(null, "", `#${remembered}`);
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the fragment is read after the first paint
    setToken(remembered);
  }, [fragment]);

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
      <Frame>
        <JoinHeading
          mark={<FrappMark />}
          title={WORDS.title}
          line={WORDS.signInLine}
        />
        <div className="fr:flex fr:flex-col fr:gap-3">
          <SignInWays
            returnTo={COUNCIL_REVIEW_PATH}
            onStart={() => remember(token)}
            onSignedIn={session.recheck}
            screen={COUNCIL_REVIEW_PATH}
          />
        </div>
      </Frame>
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

function LinkGone() {
  return (
    <div className="fr:flex fr:flex-col fr:gap-2">
      <JoinHeading
        gold
        eyebrow={WORDS.team}
        title={WORDS.goneTitle}
        line={WORDS.goneLine}
      />
    </div>
  );
}

function Review({ token }: { token: string }) {
  const review = useCouncilReview(token, { enabled: true });
  if (review.isPending) return <Reading />;
  if (!review.data) {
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
          line: failureLine(error, WORDS.failed),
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
    [WORDS.schoolEmail, review.started_by_email],
    [WORDS.toCheck, review.reference && <Reference text={review.reference} />],
    [WORDS.sentSince, review.proof && <Reference text={review.proof} />],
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
      <div className="fr:flex fr:flex-col fr:gap-2">
        <JoinHeading
          gold
          eyebrow={WORDS.team}
          title={review.council_name}
          line={`${review.school_name} · ${WORDS.started(meetingWhenLabel(review.started_at))}`}
        />
      </div>
      <Group>
        {facts.map(([label, value]) =>
          value ? (
            <div
              key={label}
              role="listitem"
              className="fr:flex fr:min-h-row-compact fr:items-baseline fr:gap-4 fr:border-t fr:border-line fr:px-control-inset fr:py-2.5 fr:first:border-t-0"
            >
              <span className="fr:w-36 fr:shrink-0 fr:text-meta fr:text-text-muted">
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
            <S.done aria-hidden="true" className="fr:size-icon fr:text-ok" />
          ) : (
            <S.waiting
              aria-hidden="true"
              className="fr:size-icon fr:text-warn"
            />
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
            variant="main"
            pending={decide.isPending && decide.variables === "approve"}
            disabled={decide.isPending}
            onClick={() => answer("approve")}
          >
            {WORDS.approve}
          </Button>
          {review.status === "waiting" ? (
            <Button
              pending={decide.isPending && decide.variables === "ask"}
              disabled={decide.isPending}
              onClick={() => answer("ask")}
            >
              {WORDS.ask}
            </Button>
          ) : null}
        </div>
      )}
    </>
  );
}

/** What a council gave to check, a link when it is one (`councilReferenceHref`). */
function Reference({ text }: { text: string }) {
  const href = councilReferenceHref(text);
  if (!href) return text;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      className="fr:text-text fr:underline fr:underline-offset-4"
    >
      {text}
    </a>
  );
}
