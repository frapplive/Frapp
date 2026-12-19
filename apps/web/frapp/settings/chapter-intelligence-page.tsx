"use client";

import { useState } from "react";
import { errorCopy, useAskStatus, useSetAskDiagnostics } from "@repo/hooks";
import { settingMark } from "@repo/hooks/settings-search";
import {
  CHAPTER_INTELLIGENCE_WORDS as WORDS,
  useChapterIntelligenceSettings,
} from "@repo/hooks/chapter-intelligence-settings";
import {
  AI_SETTINGS_COPY,
  ASK_DIAGNOSTICS_COPY,
  ASK_DIAGNOSTICS_DAYS,
  OFFLINE_WORD,
  formatAiAnswerDate,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";

/**
 * Settings › Chapter › Frapp Intelligence (3F9, #7451; R15Settings): the
 * president's four switches, today's (`AI_SWITCHES`), each saving the
 * moment it flips, with Include channel messages nested under Questions and
 * requests and waiting on it to be turned on, never off. Not a feature
 * page: no module switch, no tabs, the window's title over it, as Semester.
 *
 * Every officer who opens it reads the switches, so a vice president can
 * tell a member why a feature is missing; only the president changes them
 * (`can_change`, which the PATCH checks again and records in Logs). The
 * model is `@repo/hooks/chapter-intelligence-settings`, which the phone's
 * screen (`apps/mobile/frapp/settings/chapter-intelligence-screen.tsx`)
 * draws too.
 *
 * Diagnostics, today's beta window on Ask for the one chapter the server
 * offers it to, stays here on web only, as today (Paul, 2026-11-27: nothing
 * a member acts on from the phone).
 */
export function ChapterIntelligencePage() {
  const { isOffline } = useNetwork();
  const ai = useChapterIntelligenceSettings({ tell });
  const diagnosticsOffered =
    useAskStatus({ enabled: ai.status === "ready" }).data?.diagnostics
      ?.offered === true;

  if (!ai.access.reads) return <EmptyLine>{WORDS.cantOpen}</EmptyLine>;
  if (ai.status === "unavailable") {
    return <EmptyLine>{WORDS.unavailable}</EmptyLine>;
  }
  if (ai.status === "loading") {
    return (
      <Skeleton label={WORDS.loading}>
        <Group>
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
        </Group>
      </Skeleton>
    );
  }
  if (ai.status === "error") {
    return (
      <ErrorCard
        title={WORDS.loadFailed}
        onRetry={ai.retry}
        retrying={ai.retrying}
      />
    );
  }
  return (
    <div className="fr:flex fr:flex-col fr:gap-6">
      <section
        id="settings-chapter-intelligence"
        {...settingMark("chapter-ai")}
        className="fr:flex fr:flex-col fr:gap-1"
      >
        {diagnosticsOffered ? (
          <SectionHeader title={WORDS.featuresHeading} />
        ) : null}
        <Group>
          {ai.rows.map((row) => (
            <Row
              key={row.key}
              title={row.label}
              meta={row.line}
              emphasis={row.muted ? "read" : "normal"}
              className={row.nested ? "fr:pl-10" : undefined}
              trailing={
                <Switch
                  track="chapter-intelligence-page: row label"
                  label={row.label}
                  checked={row.checked}
                  locked={
                    ai.canChange ? false : AI_SETTINGS_COPY.presidentOnlyWord
                  }
                  disabled={
                    ai.pending ||
                    isOffline ||
                    // Waiting on its parent blocks turning it on, never off.
                    row.waits
                  }
                  onCheckedChange={(next) => void ai.flip(row.key, next)}
                />
              }
            />
          ))}
        </Group>
        {ai.footnote ? <Footnote>{ai.footnote}</Footnote> : null}
      </section>
      {diagnosticsOffered ? <Diagnostics offline={isOffline} /> : null}
    </div>
  );
}

function tell(line: string) {
  toast({ line, track: "chapter-intelligence-page: line" });
}

function Footnote({ children }: { children: string }) {
  return (
    <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">{children}</p>
  );
}

/**
 * Diagnostics: a button with its state in words, not a switch, since it
 * turns itself off on a date. Starting asks first, naming the end date and
 * what members will see; stopping deletes what was kept, so it asks too.
 */
function Diagnostics({ offline }: { offline: boolean }) {
  const status = useAskStatus();
  const change = useSetAskDiagnostics();
  const [asking, setAsking] = useState<"start" | "stop" | null>(null);
  // The end date the confirm names, counted when it opens.
  const [endsOn, setEndsOn] = useState("");
  const diagnostics = status.data?.diagnostics;
  if (!diagnostics?.offered) return null;
  const endsAt = diagnostics.ends_at;

  const set = (on: boolean) => {
    setAsking(null);
    change
      .mutateAsync(on)
      .then(() =>
        tell(on ? ASK_DIAGNOSTICS_COPY.started : ASK_DIAGNOSTICS_COPY.stopped),
      )
      .catch((error: unknown) =>
        tell(`${ASK_DIAGNOSTICS_COPY.failed} ${errorCopy(error)}`),
      );
  };
  const ask = (next: "start" | "stop") => {
    setEndsOn(
      formatAiAnswerDate(
        new Date(
          Date.now() + ASK_DIAGNOSTICS_DAYS * 24 * 60 * 60 * 1000,
        ).toISOString(),
      ),
    );
    setAsking(next);
  };

  return (
    <section
      id="settings-ask-diagnostics"
      className="fr:flex fr:flex-col fr:gap-1"
    >
      <SectionHeader title={ASK_DIAGNOSTICS_COPY.heading} />
      <Group>
        <Row
          title={ASK_DIAGNOSTICS_COPY.label}
          meta={
            endsAt
              ? ASK_DIAGNOSTICS_COPY.on(formatAiAnswerDate(endsAt))
              : ASK_DIAGNOSTICS_COPY.off
          }
          trailing={
            diagnostics.can_change ? (
              <Button
                size="small"
                unmet={offline ? OFFLINE_WORD : null}
                pending={change.isPending}
                onClick={() => ask(endsAt ? "stop" : "start")}
              >
                {endsAt
                  ? ASK_DIAGNOSTICS_COPY.stop
                  : ASK_DIAGNOSTICS_COPY.start}
              </Button>
            ) : null
          }
        />
      </Group>
      <Footnote>
        {diagnostics.can_change
          ? ASK_DIAGNOSTICS_COPY.footnote
          : `${ASK_DIAGNOSTICS_COPY.presidentOnly} ${ASK_DIAGNOSTICS_COPY.footnote}`}
      </Footnote>
      <Dialog
        open={asking !== null}
        onOpenChange={(open) => {
          if (!open) setAsking(null);
        }}
        title={
          asking === "stop"
            ? ASK_DIAGNOSTICS_COPY.confirmStopTitle
            : ASK_DIAGNOSTICS_COPY.confirmStartTitle
        }
        line={
          asking === "stop"
            ? ASK_DIAGNOSTICS_COPY.confirmStopBody
            : ASK_DIAGNOSTICS_COPY.confirmStartBody(endsOn)
        }
        actions={
          <>
            <Button variant="quiet" onClick={() => setAsking(null)}>
              {ASK_DIAGNOSTICS_COPY.cancel}
            </Button>
            {asking === "stop" ? (
              <Button variant="quietDanger" onClick={() => set(false)}>
                {ASK_DIAGNOSTICS_COPY.confirmStop}
              </Button>
            ) : (
              <Button variant="main" onClick={() => set(true)}>
                {ASK_DIAGNOSTICS_COPY.confirmStart}
              </Button>
            )}
          </>
        }
      />
    </section>
  );
}
