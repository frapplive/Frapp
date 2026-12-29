"use client";

import { useState, type FormEvent } from "react";
import { formatTimeOfDay } from "@repo/formatting";
import {
  COUNCIL_CHECK_IN_WORDS as WORDS,
  NO_COUNCIL_ROLE,
  type CouncilCheckInHere,
  type CouncilCheckInStart,
} from "@repo/hooks/council-check-in";
import {
  councilCount,
  councilEventEnd,
  councilPersonLine,
} from "@repo/hooks/council-events";
import { COUNCIL_VISIT_WORDS } from "@repo/hooks/council-visits";
import {
  useCouncilCheckInForm,
  useCouncilScan,
  type CouncilScanRefusal,
  type ScanAgain,
} from "@repo/hooks/use-council-check-in";
import {
  CHECK_IN_LINK_TOKEN_PARAM,
  COUNCIL_CHECK_IN_NAME_MAX,
  COUNCIL_CHECK_IN_PARAM,
} from "@repo/validation";
import { signInPath } from "@/lib/auth/redirect";
import { useStartSession } from "../../start/use-start-session";
import { cardFacts } from "@repo/chat-core/card-lines";
import { ChapterMark, markOf } from "@repo/ui/web/chapter-mark";
import { EventTicket } from "@repo/ui/web/event-ticket";
import { Button, ButtonLink } from "@repo/ui/web/button";
import { Face } from "@repo/ui/web/face";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { Field, TextField } from "@repo/ui/web/field";
import { Picker } from "@repo/ui/web/picker";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { ErrorCard } from "@repo/ui/web/error-card";
import {
  Skeleton,
  SkeletonControl,
  SkeletonTicket,
} from "@repo/ui/web/skeleton";
import { Symbol } from "@repo/ui/web/symbol";
import { keepScan, keptScan } from "./kept-scan";

/**
 * What a council event's code opens in a browser (#8909, #9148): the event's
 * ticket, stamped at once for a member of one of its chapters, and over a
 * short form for anyone else. The app opens its own page for the same
 * link (`apps/mobile/frapp/council/check-in-screen.tsx`).
 */
export function CheckInPage({
  eventId,
  token,
}: {
  eventId: string;
  token: string;
}) {
  const session = useStartSession();
  const [kept] = useState(() => keptScan(eventId));
  const scan = useCouncilScan({
    eventId,
    token,
    // An account that can't be asked about still has the form.
    signedIn:
      session.state === "checking" ? null : session.state === "signed-in",
    kept,
    onStarted: keepScan,
  });
  switch (scan.at) {
    case "loading":
      return (
        <Skeleton
          label={WORDS.loading}
          className="fr:flex fr:flex-col fr:gap-5"
        >
          <SkeletonTicket next />
          <SkeletonControl />
          <SkeletonControl />
        </Skeleton>
      );
    case "refused":
      return <Refused why={scan.why} again={scan.again} />;
    case "failed":
      return (
        <ErrorCard
          title={WORDS.failed}
          error={scan.error}
          retrying={scan.retrying}
          onRetry={scan.retry}
        />
      );
    case "here":
      return <Here here={scan.here} />;
    case "form":
      return (
        <ShortForm
          key={scan.start.pass}
          start={scan.start}
          again={scan.again}
          signInHref={
            session.state === "signed-in" ? null : signInHref(eventId, token)
          }
        />
      );
  }
}

/** Sign-in, and back to this same scan. */
function signInHref(eventId: string, token: string): string {
  const back = new URLSearchParams({
    [COUNCIL_CHECK_IN_PARAM]: eventId,
    [CHECK_IN_LINK_TOKEN_PARAM]: token,
  });
  return signInPath(`/check-in?${back}`);
}

function Refused({
  why,
  again,
}: {
  why: CouncilScanRefusal;
  again: ScanAgain | null;
}) {
  return (
    <section
      aria-live="polite"
      className="fr:flex fr:flex-col fr:items-center fr:gap-1 fr:pt-8 fr:text-center"
    >
      <Symbol name="time" size="answer" className="fr:text-warn" />
      <h1 className="fr:m-0 fr:mt-3 fr:text-display fr:text-balance">
        {WORDS[why]}
      </h1>
      {again ? (
        <div className="fr:mt-8">
          <Button
            label={WORDS.tryAgain}
            track="council check-in: try again"
            pending={again.running}
            onClick={again.run}
          />
        </div>
      ) : why === "changed" ? (
        <p className="fr:m-0 fr:text-label fr:text-text-muted">
          {WORDS.changedLine}
        </p>
      ) : null}
    </section>
  );
}

/** The event's own ticket over what there is to do, stamped once it's done. */
function CheckInTicket({
  event,
  line,
  done = false,
}: {
  event: CouncilCheckInStart["event"];
  /** Whose event it is, or when they checked in. */
  line: string;
  done?: boolean;
}) {
  return (
    <section aria-live="polite">
      <EventTicket
        {...councilEventEnd(event.name)}
        name={(atClass) => <h1 className={atClass}>{event.name}</h1>}
        day={done ? WORDS.youreHere : WORDS.title}
        time={line}
        around={{
          when: (drawn) =>
            done ? (
              <div className="fr:flex fr:items-center fr:gap-3">
                <Symbol
                  name="done"
                  size="answer"
                  className="fr:shrink-0 fr:text-paper-ink-light"
                />
                <div className="fr:min-w-0">{drawn}</div>
              </div>
            ) : (
              drawn
            ),
        }}
      />
    </section>
  );
}

function Here({ here }: { here: CouncilCheckInHere }) {
  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      <CheckInTicket
        done
        event={here.event}
        line={cardFacts(
          formatTimeOfDay(here.checked_in_at),
          WORDS.shared(here.council.name),
        )}
      />
      <section className="fr:flex fr:flex-col fr:gap-2">
        <SectionHeader title={here.chapter.name} count={councilCount(here)} />
        <Group>
          {here.here_people.map((person) => (
            <Row
              key={person.id}
              size="compact"
              lead={<Face name={person.name} />}
              title={person.name}
              meta={councilPersonLine(person) ?? undefined}
              trailing={
                <span className="fr:text-meta fr:whitespace-nowrap fr:text-text-muted">
                  {cardFacts(
                    person.typed && COUNCIL_VISIT_WORDS.typed,
                    formatTimeOfDay(person.checked_in_at),
                  )}
                </span>
              }
            />
          ))}
        </Group>
      </section>
    </div>
  );
}

function ShortForm({
  start,
  again,
  signInHref: signIn,
}: {
  start: CouncilCheckInStart;
  again: ScanAgain;
  signInHref: string | null;
}) {
  const form = useCouncilCheckInForm(start);
  useFailureToast(form.failure, {
    track: "council check-in: form failed",
    retry: form.submit,
  });
  if (form.refused) {
    return (
      <Refused
        why={form.refused}
        again={form.refused === "gone" ? null : again}
      />
    );
  }
  if (form.done) {
    const { name, done } = form.done;
    return (
      <div className="fr:flex fr:flex-col fr:items-start fr:gap-5">
        <CheckInTicket
          done
          event={done.event}
          line={cardFacts(name, formatTimeOfDay(done.checked_in_at))}
        />
        <p className="fr:m-0 fr:flex fr:items-center fr:gap-3">
          <ChapterMark {...markOf(done.chapter)} size="wide" />
          {done.chapter.name}
        </p>
        <Button
          label={WORDS.someoneElse}
          track="council check-in: someone else"
          onClick={form.someoneElse}
        />
      </div>
    );
  }
  return (
    <form
      noValidate
      className="fr:flex fr:flex-col fr:gap-5"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        form.submit();
      }}
    >
      <CheckInTicket event={start.event} line={start.council.name} />
      <Field label={WORDS.name}>
        <TextField
          autoComplete="name"
          autoCapitalize="words"
          maxLength={COUNCIL_CHECK_IN_NAME_MAX}
          value={form.draft.name}
          onChange={(event) => form.change({ name: event.target.value })}
        />
      </Field>
      <Field label={WORDS.chapter}>
        <div className="fr:self-start">
          <Picker
            size="base"
            placeholder={WORDS.pickChapter}
            value={form.draft.chapterId}
            onChange={(chapterId) => form.change({ chapterId })}
            options={start.chapters.map((chapter) => ({
              value: chapter.id,
              label: chapter.name,
              lead: <ChapterMark {...markOf(chapter)} size="wide" />,
            }))}
          />
        </div>
      </Field>
      {start.roles.length > 0 ? (
        <Field label={WORDS.role}>
          <div className="fr:self-start">
            <Picker
              size="base"
              placeholder={COUNCIL_VISIT_WORDS.choose}
              value={form.draft.role}
              onChange={(role) => form.change({ role })}
              options={[
                ...start.roles.map((role) => ({ value: role, label: role })),
                { value: NO_COUNCIL_ROLE, label: WORDS.noRole },
              ]}
            />
          </div>
        </Field>
      ) : null}
      <div className="fr:flex fr:items-center fr:justify-between fr:gap-4">
        {signIn ? (
          <div className="fr:-ml-4">
            <ButtonLink
              label={WORDS.signIn}
              href={signIn}
              variant="plain"

              track="council check-in: sign in"
            />
          </div>
        ) : (
          <span />
        )}
        <Button
          label={WORDS.submit}
          type="submit"
          variant="main"
          pending={form.sending}
          unmet={form.unmet}
        />
      </div>
    </form>
  );
}
