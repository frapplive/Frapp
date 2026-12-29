"use client";

import { useState, type ReactNode } from "react";
import {
  LINKED_APPS_WORDS,
  linkedStatusLabel,
  settingsPageById,
  useCurrentChapter,
} from "@repo/hooks";
import {
  CLAUDE_SAMPLE,
  CLAUDE_WORDS,
  useClaudeLink,
  useClaudeQuestions,
  useDisconnectAiApp,
} from "@repo/hooks/ai-connections";
import { failureLine } from "@repo/hooks/error-copy";
import { settingMark } from "@repo/hooks/settings-search";
import { claudeChatUrl, CONTROL_WORDS } from "@repo/validation";
import { Bubble } from "@repo/ui/web/bubble";
import { Button, ButtonLink } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Group } from "@repo/ui/web/group";
import { LinkButton } from "@repo/ui/web/link-button";
import { MoreMenu } from "@repo/ui/web/menu";
import { Row, RowValue } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { StringLights } from "@repo/ui/web/string-lights";
import { Symbol } from "@repo/ui/web/symbol";
import { errorToast } from "@repo/ui/web/toast";
import { StatusSymbol } from "@repo/ui/web/word-mark";

const newTab = { target: "_blank", rel: "noopener noreferrer" } as const;

/**
 * Settings › Linked apps › Claude (#9371): a member's own Claude and the open
 * chapter under one string of lights. Unlit, it shows what Claude could
 * answer and Connect, which goes to Claude's own page; lit, it is what to ask
 * next. The phone's is `apps/mobile/frapp/settings/claude-screen.tsx`.
 */
export function ClaudePage({ onBack }: { onBack: () => void }) {
  const { apps, connected, addUrl } = useClaudeLink();
  return (
    <section
      className="fr:flex fr:max-w-ask-column fr:flex-col fr:gap-1"
      {...settingMark("claude")}
    >
      <div className="fr:mb-2">
        <LinkButton
          label={settingsPageById("linked-apps").title}
          symbol="back"
          onClick={onBack}
        />
      </div>
      <SectionHeader
        title={CLAUDE_WORDS.name}
        action={connected ? <ClaudeMenu /> : undefined}
      />
      {connected === undefined && apps.isError ? (
        <ErrorCard
          title={CLAUDE_WORDS.loadFailed}
          error={apps.error}
          onRetry={() => void apps.refetch()}
        />
      ) : connected === undefined ? (
        <Skeleton label={CLAUDE_WORDS.name}>
          <Group>
            <SkeletonRow lead="none" size="compact" />
            <SkeletonRow lead="none" size="compact" />
            <SkeletonRow lead="none" size="compact" />
          </Group>
        </Skeleton>
      ) : (
        <div className="fr:flex fr:flex-col fr:gap-4">
          <StringLights lit={connected} />
          {connected ? <AskClaude /> : <Sample connectUrl={addUrl} />}
        </div>
      )}
    </section>
  );
}

/** What it can answer, and Connect. */
function Sample({ connectUrl }: { connectUrl: string | undefined }) {
  return (
    <>
      <div className="fr:flex fr:flex-col fr:gap-2.5">
        <div className="fr:@container fr:flex fr:justify-end">
          <Bubble>{CLAUDE_SAMPLE.question}</Bubble>
        </div>
        <Group>
          {CLAUDE_SAMPLE.answer.map(({ day, what, when }) => (
            <Row
              key={day}
              size="compact"
              lead={<Day>{day}</Day>}
              title={what}
              trailing={<RowValue>{when}</RowValue>}
            />
          ))}
        </Group>
      </div>
      <div className="fr:flex fr:justify-end">
        <ButtonLink
          label={LINKED_APPS_WORDS.connect}
          says={`${LINKED_APPS_WORDS.connect} ${CLAUDE_WORDS.name}`}
          variant="main"
          href={connectUrl}
          {...newTab}
        />
      </div>
    </>
  );
}

const Day = ({ children }: { children: ReactNode }) => (
  <span className="fr:w-ask-fact-label fr:text-meta fr:text-text-muted">
    {children}
  </span>
);

/** The chapter it reads, and what to ask it. */
function AskClaude() {
  const chapter = useCurrentChapter().data as
    { name?: string | null } | undefined;
  const questions = useClaudeQuestions();
  return (
    <>
      <div className="fr:flex fr:items-center fr:gap-2 fr:px-1">
        <StatusSymbol status="done" word={linkedStatusLabel("connected")} />
        <span className="fr:min-w-0 fr:truncate">{chapter?.name}</span>
      </div>
      <div className="fr:flex fr:flex-col fr:gap-1">
        <SectionHeader title={CLAUDE_WORDS.ask} />
        <Group>
          {questions.map((question) => (
            <Row
              key={question}
              size="compact"
              title={question}
              track="Ask Claude question"
              href={claudeChatUrl(question)}
              newTab
              trailing={
                <Symbol
                  name="opens"
                  size="small"
                  className="fr:text-text-muted"
                />
              }
            />
          ))}
        </Group>
      </div>
    </>
  );
}

/** Open Claude, and Disconnect, which asks first. */
function ClaudeMenu() {
  const [asking, setAsking] = useState(false);
  const disconnect = useDisconnectAiApp();
  return (
    <>
      <MoreMenu
        size="small"
        label={LINKED_APPS_WORDS.more(CLAUDE_WORDS.name)}
        entries={[
          {
            label: CLAUDE_WORDS.open,
            icon: "opens",
            onSelect: () => window.open(claudeChatUrl(), "_blank", "noopener"),
          },
          {
            label: LINKED_APPS_WORDS.disconnect,
            icon: "disconnect",
            danger: true,
            disabled: disconnect.isPending,
            onSelect: () => setAsking(true),
          },
        ]}
      />
      <Dialog
        track="claude-page: disconnect"
        open={asking}
        onOpenChange={setAsking}
        title={CLAUDE_WORDS.asking.title}
        line={CLAUDE_WORDS.asking.line}
        actions={
          <>
            <Button
              label={CONTROL_WORDS.cancel}
              size="small"
              onClick={() => setAsking(false)}
            />
            <Button
              label={LINKED_APPS_WORDS.disconnect}
              size="small"
              variant="danger"
              onClick={() => {
                setAsking(false);
                disconnect.mutate("claude", {
                  onError: (error) =>
                    errorToast({
                      line: failureLine(error, CLAUDE_WORDS.disconnectFailed),
                      track: "claude-page: disconnect failed",
                    }),
                });
              }}
            />
          </>
        }
      />
    </>
  );
}
