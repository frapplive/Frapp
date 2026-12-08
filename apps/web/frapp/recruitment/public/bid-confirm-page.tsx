"use client";

import { statusOf } from "@repo/api-sdk";
import { formatDay } from "@repo/formatting";
import {
  useConfirmRushBidByToken,
  useRushBidConfirmationPreview,
  type RushBidConfirmationPreview,
} from "@repo/hooks";
import { RUSH_BID_CONFIRM_WORDS as WORDS } from "@repo/validation";
import { Button } from "../../ui/button";
import { ErrorCard, Skeleton, SkeletonLine } from "../../ui/states";
import { useFragmentToken } from "./fragment-token";
import { PublicNotice } from "./public-header";

/**
 * The PNM's one tap in the new look (3G9, #7422; R15Recruit "Confirming a
 * bid", "A used link"): where the email "Confirm you accepted FIJI's bid"
 * lands, sent the moment a member records an acceptance
 * (`ifc-recruitment.md` § Bids). No account.
 *
 * Opening the page reads only, so a mail scanner that follows the link
 * confirms nothing; the button confirms. The token stays in the address
 * bar, as on today's page, so a reload still opens the bid.
 */
export function BidConfirmPage() {
  const token = useFragmentToken({ drop: false });
  if (token === undefined) return <Opening />;
  if (token === null) return <LinkGone />;
  return <ConfirmBid token={token} />;
}

function Opening() {
  return (
    <Skeleton
      label={WORDS.loadingTitle}
      className="fr:flex fr:flex-col fr:gap-3"
    >
      <SkeletonLine width="medium" />
      <SkeletonLine width="long" size="meta" />
    </Skeleton>
  );
}

function LinkGone() {
  return <PublicNotice title={WORDS.goneTitle} body={WORDS.goneBody} />;
}

function ConfirmBid({ token }: { token: string }) {
  const preview = useRushBidConfirmationPreview(token);
  const confirm = useConfirmRushBidByToken();

  if (preview.isPending) return <Opening />;
  if (preview.isError) {
    // A token the API refuses outright (a cut-off or mangled link) is as
    // dead as one it no longer knows.
    const status = statusOf(preview.error);
    if (status === 404 || status === 400) return <LinkGone />;
    return (
      <ErrorCard
        title={WORDS.failedTitle}
        body={WORDS.failedBody}
        onRetry={() => void preview.refetch()}
        retrying={preview.isFetching}
      />
    );
  }
  if (!preview.data) return <LinkGone />;
  // The bid was answered, expired or confirmed elsewhere between opening the
  // page and the tap: the API answers that link with a 404, as the preview
  // does, so it reads the same.
  if (confirm.isError && statusOf(confirm.error) === 404) return <LinkGone />;
  return (
    <BidCard
      bid={preview.data}
      pending={confirm.isPending}
      failure={confirm.isError ? confirm.error : undefined}
      onConfirm={() => confirm.mutate(token)}
    />
  );
}

/**
 * The bid, its state first (rulebook § 6): waiting with the one button, then
 * what the tap did, or that there is nothing left to confirm.
 */
function BidCard({
  bid,
  pending,
  failure,
  onConfirm,
}: {
  bid: RushBidConfirmationPreview;
  pending: boolean;
  /** Why the last tap failed, read through the shared words. */
  failure: unknown;
  onConfirm: () => void;
}) {
  const title = WORDS.title(bid.chapter_name);
  if (bid.status === "confirmed") {
    return (
      <PublicNotice
        title={title}
        body={
          <>
            <span className="fr:block fr:text-text">{WORDS.confirmed}</span>
            {bid.invite_sent
              ? WORDS.invited(bid.chapter_name)
              : WORDS.inTouch(bid.chapter_name)}
          </>
        }
      />
    );
  }
  if (bid.status === "closed") {
    return <PublicNotice title={title} body={WORDS.closed(bid.chapter_name)} />;
  }
  const expires = bid.expires_at ? formatDay(bid.expires_at) : null;
  return (
    <section className="fr:flex fr:flex-col fr:gap-4">
      <div className="fr:flex fr:flex-col fr:gap-2">
        <h1 className="fr:m-0 fr:text-heading fr:text-text">{title}</h1>
        <p className="fr:m-0 fr:text-body fr:text-text">
          {WORDS.waiting(bid.recorded_by_name ?? null)}
        </p>
      </div>
      <div>
        <Button
          type="button"
          variant="main"
          pending={pending}
          onClick={onConfirm}
        >
          {WORDS.confirm}
        </Button>
      </div>
      {failure !== undefined ? (
        <ErrorCard
          title={WORDS.confirmFailed}
          error={failure}
          onRetry={onConfirm}
          retrying={pending}
        />
      ) : null}
      <p className="fr:m-0 fr:text-body fr:text-text-muted">
        {WORDS.leaveIt(expires)}
      </p>
    </section>
  );
}
