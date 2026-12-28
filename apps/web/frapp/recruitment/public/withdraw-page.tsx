"use client";

import { failureLine } from "@repo/hooks/error-copy";
import { useRef, useState } from "react";
import {
  useInterestFormWithdrawalPreview,
  useWithdrawInterestForm,
  type InterestFormWithdrawalScope,
} from "@repo/hooks";
import { statusOf } from "@repo/api-sdk";
import { INTEREST_FORM_WITHDRAW_COPY as COPY } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { RadioInput } from "@repo/ui/web/checkbox";
import { cn } from "../../ui/cn";
import {
  actionFailure,
  type ActionFailure,
  useFailureToast,
} from "@repo/ui/web/failure-toast";
import { Group } from "@repo/ui/web/group";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonLine } from "@repo/ui/web/skeleton";
import { useFragmentToken } from "./fragment-token";
import { PublicNotice } from "./public-header";

/**
 * The withdraw link's page in the new look (3G9, #7422; R15Recruit
 * "Withdraw", "Delete everywhere", "A used link"), as small as the job: pick
 * one of two, Continue, confirm, done. Unsubscribe pages from Mailchimp and
 * Google set the pattern: one screen, one choice, no account.
 *
 * Its words are today's page's exactly (`INTEREST_FORM_WITHDRAW_COPY`):
 * what deleting means is privacy copy and Paul's to set.
 */
export function WithdrawPage() {
  const token = useFragmentToken({ drop: true });
  if (token === undefined) return <Opening />;
  if (token === null) return <LinkGone />;
  return <Withdraw token={token} />;
}

function Opening() {
  return (
    <Skeleton label="Opening" className="fr:flex fr:flex-col fr:gap-3">
      <SkeletonLine width="long" />
      <SkeletonLine width="full" size="meta" />
      <SkeletonLine width="medium" size="meta" />
    </Skeleton>
  );
}

function LinkGone() {
  return <PublicNotice title={COPY.invalidTitle} body={COPY.invalidBody} />;
}

function Withdraw({ token }: { token: string }) {
  const preview = useInterestFormWithdrawalPreview(token);
  const withdraw = useWithdrawInterestForm();
  const [scope, setScope] = useState<InterestFormWithdrawalScope | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const again = useRef<() => void>(undefined);
  useFailureToast(failure, {
    track: "withdraw-page: withdraw failed",
    retry: () => again.current?.(),
  });

  // Done first: the link is spent once it worked, and a refetch of its
  // preview (on reconnecting) fails without unsaying what happened.
  if (done) return <PublicNotice title={COPY.title} body={done} />;
  if (gone) return <LinkGone />;
  if (preview.isPending) return <Opening />;
  if (preview.isError && !preview.data) {
    const status = statusOf(preview.error);
    if (status === 404 || status === 400) return <LinkGone />;
    return (
      <ErrorCard
        title={COPY.loadFailedTitle}
        error={preview.error}
        onRetry={() => void preview.refetch()}
        retrying={preview.isFetching}
      />
    );
  }
  if (!preview.data) return <LinkGone />;

  const chapter = preview.data.chapter_name;

  const options: {
    scope: InterestFormWithdrawalScope;
    label: string;
    line: string;
  }[] = [
    {
      scope: "chapter",
      label: COPY.chapter(chapter),
      line:
        preview.data.kind === "council"
          ? COPY.councilLine(chapter)
          : COPY.chapterLine(chapter),
    },
    {
      scope: "everywhere",
      label: COPY.everywhere,
      line: preview.data.at_school
        ? COPY.everywhereLine
        : COPY.everywhereLineNoSchool,
    },
  ];

  function run() {
    if (!scope) return;
    setFailure(null);
    withdraw.mutate(
      { token, scope },
      {
        onSuccess: () =>
          setDone(
            scope === "chapter"
              ? COPY.doneChapter(chapter)
              : COPY.doneEverywhere,
          ),
        onError: (error) => {
          const status = statusOf(error);
          if (status === 400 || status === 404) {
            setGone(true);
            return;
          }
          again.current = run;
          setFailure(actionFailure(error, failureLine(error, COPY.failed)));
        },
      },
    );
  }

  return (
    <section className="fr:flex fr:flex-col fr:gap-5">
      <div className="fr:flex fr:flex-col fr:gap-2">
        <h1 className="fr:m-0 fr:text-heading fr:text-text">{COPY.title}</h1>
        <p className="fr:m-0 fr:text-body fr:text-text-muted">
          {COPY.intro(chapter)}
        </p>
      </div>

      {confirming && scope ? (
        <div className="fr:flex fr:flex-col fr:gap-4">
          <p className="fr:m-0 fr:text-body fr:text-text">
            {scope === "chapter"
              ? COPY.confirmChapter(chapter)
              : COPY.confirmEverywhere}
          </p>
          <div className="fr:flex fr:items-center fr:gap-2">
            <Button
              label={withdraw.isPending ? COPY.working : COPY.confirm}
              type="button"
              variant={scope === "everywhere" ? "danger" : "main"}
              pending={withdraw.isPending}
              onClick={run}
            />
            <Button
              label={COPY.back}
              type="button"
              disabled={withdraw.isPending}
              onClick={() => {
                // Its Try again would withdraw from the choice gone back on.
                setFailure(null);
                setConfirming(false);
              }}
            />
          </div>
        </div>
      ) : (
        <div className="fr:flex fr:flex-col fr:gap-4">
          <div role="radiogroup" aria-label={COPY.title}>
            <Group role="presentation">
              {options.map((option) => {
                const id = `withdraw-${option.scope}`;
                const picked = scope === option.scope;
                return (
                  <label
                    key={option.scope}
                    htmlFor={id}
                    className={cn(
                      "fr:flex fr:cursor-pointer fr:items-start fr:gap-3 fr:border-t fr:border-line fr:px-control-inset fr:py-3 fr:first:border-t-0 fr:hover:bg-fill-hover",
                      picked && "fr:bg-fill-hover",
                    )}
                  >
                    <RadioInput
                      id={id}
                      name="withdraw-scope"
                      value={option.scope}
                      checked={picked}
                      onChange={() => setScope(option.scope)}
                    />
                    <span className="fr:flex fr:min-w-0 fr:flex-col fr:gap-0.5">
                      <span className="fr:text-body fr:font-semibold fr:text-text">
                        {option.label}
                      </span>
                      <span className="fr:text-meta fr:text-text-muted">
                        {option.line}
                      </span>
                    </span>
                  </label>
                );
              })}
            </Group>
          </div>
          <div>
            <Button
              label={COPY.continue}
              type="button"
              variant="main"
              disabled={!scope}
              onClick={() => setConfirming(true)}
            />
          </div>
        </div>
      )}
    </section>
  );
}
