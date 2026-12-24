"use client";

import { useState, type ReactNode } from "react";
import { exportFileName, rowsToCsv } from "@repo/formatting";
import {
  SCHOOL_PAGE_WORDS as WORDS,
  schoolExportRows,
  schoolPageLine,
} from "@repo/hooks/council-school";
import {
  useMySchoolPages,
  useSchoolPageView,
} from "@repo/hooks/use-council-school";
import {
  DELETE_ACCOUNT_WORDS,
  moreLabel,
  SCHOOL_PAGE_PATH,
  type SchoolPage,
} from "@repo/validation";
import { signOutCurrentSession } from "@/lib/auth/session";
import { downloadBlob } from "../download";
import { useLeaveAccount } from "../gate/use-leave-account";
import { JoinHeading } from "../onboarding/join/join-frame";
import { useJoinSession } from "../onboarding/join/join-session";
import { SignInWays } from "../onboarding/join/sign-in-ways";
import { FrappLockup } from "../onboarding/onboarding-frame";
import { ChapterMark } from "../shell/chapter-mark";
import { Button } from "../ui/button";
import { MoreMenu } from "../ui/menu";
import { Picker } from "../ui/picker";
import { ErrorCard, Skeleton, SkeletonLine, SkeletonRow } from "../ui/states";
import { S } from "../ui/symbol";
import { errorToast } from "../ui/toast";
import { Window } from "../ui/window";
import { SchoolPageBody } from "./school-page-body";

const nothing = () => {};

/**
 * What councils share with someone at the school (#8827), at `/school` from
 * the email about it. They sign in with the address the council added, join
 * nothing, and read one page: the numbers and lists that council ticked.
 * The sign-in is asked for here, as `/council-review` does.
 */
export function CouncilSchoolPage() {
  const session = useJoinSession();
  if (session.state === "checking") {
    return (
      <Frame>
        <Reading />
      </Frame>
    );
  }
  if (session.state === "failed") {
    return (
      <Frame narrow>
        <ErrorCard onRetry={session.recheck} />
      </Frame>
    );
  }
  if (session.state === "signed-out" || !session.user) {
    return (
      <Frame narrow>
        <JoinHeading
          mark={<FrappLockup />}
          title={WORDS.title}
          line={WORDS.signInLine}
        />
        <div className="fr:flex fr:flex-col fr:gap-3">
          <SignInWays
            returnTo={SCHOOL_PAGE_PATH}
            onStart={nothing}
            onSignedIn={session.recheck}
            screen={SCHOOL_PAGE_PATH}
          />
        </div>
      </Frame>
    );
  }
  return (
    <Pages
      key={session.user.id}
      userId={session.user.id}
      email={session.user.email ?? ""}
      onSignedOut={session.recheck}
    />
  );
}

function Frame({
  narrow = false,
  children,
}: {
  /** One short thing in the middle, rather than a page. */
  narrow?: boolean;
  children: ReactNode;
}) {
  return (
    <Window>
      <main
        aria-label={WORDS.title}
        className="fr:relative fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:items-center fr:overflow-y-auto fr:py-12"
      >
        <div
          className={
            narrow
              ? "fr:my-auto fr:flex fr:w-dialog fr:max-w-full fr:shrink-0 fr:flex-col fr:gap-5"
              : "fr:flex fr:w-settings-page fr:max-w-full fr:shrink-0 fr:flex-col fr:gap-6"
          }
        >
          {children}
        </div>
      </main>
    </Window>
  );
}

function Reading() {
  return (
    <Skeleton label={WORDS.loading} className="fr:flex fr:flex-col fr:gap-3">
      <SkeletonLine width="medium" />
      <SkeletonLine width="short" size="meta" />
      <SkeletonRow lead="person" />
      <SkeletonRow lead="person" />
      <SkeletonRow lead="person" />
    </Skeleton>
  );
}

function Pages({
  userId,
  email,
  onSignedOut,
}: {
  userId: string;
  email: string;
  onSignedOut: () => void;
}) {
  const pages = useMySchoolPages(userId);
  const [picked, setPicked] = useState<string | null>(null);
  const out = useSignOut(onSignedOut);
  if (pages.isPending) {
    return (
      <Frame>
        <Reading />
      </Frame>
    );
  }
  if (!pages.data) {
    return (
      <Frame narrow>
        <ErrorCard
          error={pages.error}
          retrying={pages.isFetching}
          onRetry={() => void pages.refetch()}
        />
      </Frame>
    );
  }
  const page =
    pages.data.find((one) => one.council_id === picked) ?? pages.data[0];
  if (!page) return <NothingShared email={email} out={out} />;
  return (
    <Frame>
      {/* An office computer is shared, and this page names people. */}
      <div className="fr:flex fr:items-center fr:justify-end fr:gap-3">
        <span className="fr:min-w-0 fr:truncate fr:text-label fr:text-text-muted">
          {email}
        </span>
        <Button pending={out.pending} onClick={out.leave}>
          {WORDS.signOut}
        </Button>
        <AccountMenu />
      </div>
      {pages.data.length > 1 ? (
        <Picker
          label={WORDS.councils}
          value={page.council_id}
          onChange={setPicked}
          options={pages.data.map((one) => ({
            value: one.council_id,
            label: one.council_name,
          }))}
        />
      ) : null}
      <OnePage key={page.council_id} page={page} />
    </Frame>
  );
}

function useSignOut(onSignedOut: () => void) {
  const [pending, setPending] = useState(false);
  const leave = async () => {
    setPending(true);
    try {
      await signOutCurrentSession();
      onSignedOut();
    } catch {
      setPending(false);
      errorToast({
        line: WORDS.signOutFailed,
        track: "school-page: sign out failed",
      });
    }
  };
  return { pending, leave: () => void leave() };
}

/**
 * Deleting the account: someone at a school has no Settings to do it in
 * (`spec/behavior/data-retention.md` § Where it is offered).
 */
function AccountMenu() {
  const leave = useLeaveAccount({
    onFailed: (line) =>
      errorToast({ line, track: "school-page: delete account failed" }),
  });
  return (
    <>
      <MoreMenu
        label={moreLabel("your account")}
        entries={[
          {
            label: DELETE_ACCOUNT_WORDS.action,
            icon: <S.delete aria-hidden="true" />,
            danger: true,
            disabled: leave.leaving !== null,
            onSelect: leave.askToDelete,
          },
        ]}
      />
      {leave.confirmDialog}
    </>
  );
}

/** Signed in, but not with an address a council added. */
function NothingShared({
  email,
  out,
}: {
  email: string;
  out: ReturnType<typeof useSignOut>;
}) {
  return (
    <Frame narrow>
      <JoinHeading
        mark={<FrappLockup />}
        title={WORDS.noneTitle}
        line={email ? WORDS.signedInAs(email) : null}
      />
      <div className="fr:flex fr:items-center fr:justify-center fr:gap-2">
        <Button variant="main" pending={out.pending} onClick={out.leave}>
          {WORDS.otherAccount}
        </Button>
        <AccountMenu />
      </div>
    </Frame>
  );
}

function OnePage({ page }: { page: SchoolPage }) {
  const shown = useSchoolPageView(page);
  const rows = shown.view ? schoolExportRows(page, shown.view) : [];
  const line = schoolPageLine(page);
  const list = shown.views.find(({ value }) => value === shown.view)?.label;
  return (
    <>
      <header className="fr:flex fr:flex-wrap fr:items-center fr:gap-3">
        <ChapterMark
          name={page.council_name}
          text={page.council_mark_text}
          size="large"
        />
        <div className="fr:min-w-0 fr:flex-1">
          <h1 className="fr:m-0 fr:truncate fr:text-title fr:text-text">
            {page.council_name}
          </h1>
          {line ? (
            <p className="fr:m-0 fr:text-label fr:text-text-muted">{line}</p>
          ) : null}
        </div>
        {rows.length > 0 ? (
          <Button
            variant="main"
            track="Download school page"
            onClick={() =>
              downloadBlob(
                new Blob([rowsToCsv(rows)], {
                  type: "text/csv;charset=utf-8",
                }),
                exportFileName(
                  [page.council_name, list, page.term]
                    .filter(Boolean)
                    .join(" "),
                  "csv",
                ),
              )
            }
          >
            <S.download aria-hidden="true" />
            {WORDS.download}
          </Button>
        ) : null}
      </header>
      <SchoolPageBody page={page} shown={shown} />
    </>
  );
}
