"use client";

import { Command } from "cmdk";
import { useState } from "react";
import {
  SCHOOL_SEARCH_MIN_LENGTH,
  useDebouncedValue,
  useSchoolSearch,
  type ChapterCouncilRow,
  type SchoolSummary,
} from "@repo/hooks";
import { settingMark } from "@repo/hooks/settings-search";
import {
  affiliationAskingWords,
  councilRowMeta,
  councilRowStep,
  useSchoolAndCouncil,
} from "@repo/hooks/school-and-council";
import { timing } from "@repo/theme/tokens";
import {
  CHAPTER_AFFILIATIONS_COPY as COPY,
  CONTROL_WORDS,
  COUNCIL_NOTICE_SCREENS,
  OFFLINE_WORD,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { CouncilAnswerDialog } from "../council/council-answer-dialog";
import { CouncilAskDialog } from "../council/council-ask-dialog";
import { ReadNotices } from "../shell/read-notices";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { IconButton } from "../ui/icon-button";
import { ViewOnly } from "@repo/ui/web/locked";
import {
  OPTION_EMPTY_CLASS,
  OPTION_LIST_CLASS,
  OPTION_ROW_CLASS,
  OptionSearch,
} from "../ui/picker";
import { Popover } from "../ui/popover";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Symbol } from "@repo/ui/web/symbol";
import { tellAs, tellNoticeAs } from "../ui/toast";
import { CouncilMatches } from "./council-matches";

/**
 * Chapter profile › School and council's School and Councils on web
 * (#7712, #7900): today's School and council page
 * (`apps/web/components/affiliations/school-and-council-page.tsx`) in the
 * new look, above the organization type on the page of that name. The
 * school first, since every council link rides on it: pick it, or confirm
 * or decline the one Frapp proposed; then the councils at a confirmed
 * school, suggested ones first, each with the one step its link offers.
 *
 * GitHub's organization membership (ask to join, accept an invitation,
 * leave) and Slack Connect's accept or decline lay a link out the same way.
 * Unlink school and Leave council are one rare step each, so a quiet
 * button that asks first, never a "..." holding one item. A reader with
 * `chapter-config:view` sees the school and councils as facts; every step
 * takes `chapter-config:manage`, as its route does. The rules are
 * `@repo/hooks/school-and-council`; the phone's is
 * `apps/mobile/frapp/settings/chapter-profile-affiliations.tsx`.
 */
export function SchoolAndCouncil() {
  const page = useSchoolAndCouncil(
    tellAs("chapter-profile-affiliations: line"),
    tellNoticeAs("chapter-profile-affiliations: answer"),
  );
  const { isOffline } = useNetwork();
  if (!page.reads) return null;
  const { query } = page;
  if (query.isError && !query.data) {
    return (
      <ErrorCard
        title={COPY.loadFailedTitle}
        error={query.error}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  }
  if (!query.data) {
    return (
      <Skeleton label={COPY.title}>
        <Group>
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
        </Group>
      </Skeleton>
    );
  }
  const { schools, activeSchool, councils } = page.lists;
  const manages = page.manages;
  const readOnly = manages ? null : <ViewOnly />;
  const asked = page.asking ? affiliationAskingWords(page.asking) : null;
  return (
    <>
      <ReadNotices screen={COUNCIL_NOTICE_SCREENS.chapter} />
      <section
        {...settingMark("school-and-council")}
        className="fr:flex fr:flex-col fr:gap-1"
      >
        <SectionHeader title={COPY.school} action={readOnly} />
        {schools.length === 0 ? (
          <EmptyLine
            action={
              manages ? (
                <SchoolPicker
                  busy={page.isBusy("link-school")}
                  disabled={isOffline}
                  onPick={(school) => page.pickSchool(school.id)}
                />
              ) : undefined
            }
          >
            {COPY.noSchool}
          </EmptyLine>
        ) : (
          <Group>
            {schools.map((link) => {
              const busy = page.isBusy(link.link_id);
              const proposed = link.status === "proposed";
              let trailing = null;
              if (manages && proposed) {
                trailing = (
                  <span className="fr:flex fr:items-center fr:gap-1">
                    <Button
                      size="small"
                      variant="main"
                      pending={busy}
                      unmet={isOffline ? OFFLINE_WORD : null}
                      onClick={() => page.confirmSchool(link.link_id)}
                    >
                      {COPY.confirm}
                    </Button>
                    <Button
                      size="small"
                      disabled={busy}
                      unmet={isOffline ? OFFLINE_WORD : null}
                      onClick={() => page.notOurSchool(link.link_id)}
                    >
                      {COPY.notOurSchool}
                    </Button>
                  </span>
                );
              } else if (manages) {
                trailing = (
                  <IconButton
                    size="small"
                    label={`${COPY.leaveSchool}: ${link.school.name}`}
                    word={COPY.leaveSchool}
                    disabled={busy || isOffline}
                    onClick={() =>
                      page.ask({
                        kind: "unlink",
                        linkId: link.link_id,
                        name: link.school.name,
                      })
                    }
                  >
                    <Symbol name="close" />
                  </IconButton>
                );
              }
              return (
                <Row
                  key={link.link_id}
                  title={link.school.name}
                  meta={proposed ? COPY.proposedSchool : link.school.short_name}
                  trailing={trailing ?? undefined}
                />
              );
            })}
          </Group>
        )}
      </section>

      <section className="fr:flex fr:flex-col fr:gap-1">
        <SectionHeader title={COPY.councils} action={readOnly} />
        {!activeSchool ? (
          <EmptyLine>{COPY.confirmSchoolFirst}</EmptyLine>
        ) : councils.length === 0 ? (
          <EmptyLine>{COPY.noCouncils}</EmptyLine>
        ) : (
          <Group>
            {councils.map((row) => (
              <CouncilRow
                key={row.council.id}
                row={row}
                manages={manages}
                answers={page.answers}
                busy={page.councilBusy(row)}
                isOffline={isOffline}
                onAsk={() => page.join.open(row)}
                onCancel={() =>
                  row.link ? page.cancelRequest(row.link.id) : undefined
                }
                onAnswer={() => page.openInvite(row)}
                onLeave={() =>
                  row.link
                    ? page.ask({
                        kind: "leave",
                        linkId: row.link.id,
                        name: row.council.name,
                      })
                    : undefined
                }
              />
            ))}
          </Group>
        )}
      </section>

      {page.lists.joined ? <CouncilMatches /> : null}

      <Dialog
        track="chapter-profile-affiliations: asked title"
        open={page.asking !== null}
        onOpenChange={(open) => !open && page.ask(null)}
        title={asked?.title ?? ""}
        line={asked?.line}
        actions={
          <>
            <Button onClick={() => page.ask(null)}>
              {CONTROL_WORDS.cancel}
            </Button>
            <Button
              track="chapter-profile-affiliations: confirm"
              variant="danger"
              onClick={page.confirm}
            >
              {asked?.confirm ?? ""}
            </Button>
          </>
        }
      />
      <CouncilAskDialog join={page.join} />
      <CouncilAnswerDialog answer={page.answer} />
    </>
  );
}

/** A council at the school: its type, its link, and the step it offers. */
function CouncilRow({
  row,
  manages,
  answers,
  busy,
  isOffline,
  onAsk,
  onCancel,
  onAnswer,
  onLeave,
}: {
  row: ChapterCouncilRow;
  /** The school, and asking to join a council. */
  manages: boolean;
  /** Answering, canceling and leaving one. */
  answers: boolean;
  busy: boolean;
  isOffline: boolean;
  onAsk: () => void;
  onCancel: () => void;
  onAnswer: () => void;
  onLeave: () => void;
}) {
  const step = councilRowStep(row);
  const name = row.council.name;
  const unmet = isOffline ? OFFLINE_WORD : null;
  let trailing = null;
  if (manages && step === "ask") {
    trailing = (
      <Button
        size="small"
        pending={busy}
        unmet={unmet}
        aria-label={`${COPY.askToJoin}: ${name}`}
        onClick={onAsk}
      >
        {COPY.askToJoin}
      </Button>
    );
  } else if (answers && step === "cancel") {
    trailing = (
      <Button
        size="small"
        pending={busy}
        unmet={unmet}
        aria-label={`${COPY.cancelRequest}: ${name}`}
        onClick={onCancel}
      >
        {COPY.cancelRequest}
      </Button>
    );
  } else if (answers && step === "answer") {
    trailing = (
      <Button
        size="small"
        variant="main"
        pending={busy}
        unmet={unmet}
        aria-label={`${COPY.answerInvite}: ${name}`}
        onClick={onAnswer}
      >
        {COPY.answerInvite}
      </Button>
    );
  } else if (answers && step === "leave") {
    trailing = (
      <IconButton
        size="small"
        label={`${COPY.leave}: ${name}`}
        word={COPY.leave}
        disabled={busy || isOffline}
        onClick={onLeave}
      >
        <Symbol name="leave" />
      </IconButton>
    );
  }
  return (
    <Row
      title={name}
      meta={councilRowMeta(row) || undefined}
      trailing={trailing ?? undefined}
    />
  );
}

/**
 * Pick your school: a search of every school (`useSchoolSearch`); the
 * officer's pick links and confirms it in one step.
 */
function SchoolPicker({
  busy,
  disabled,
  onPick,
}: {
  busy: boolean;
  disabled: boolean;
  onPick: (school: SchoolSummary) => void;
}) {
  const [open, setOpen] = useState(false);
  const [letters, setLetters] = useState("");
  const query = useDebouncedValue(letters, timing.searchDebounce);
  const search = useSchoolSearch(query, { enabled: open });
  const tooShort = query.trim().length < SCHOOL_SEARCH_MIN_LENGTH;
  const items = tooShort ? [] : (search.data ?? []);
  const status = tooShort
    ? COPY.typeMore
    : search.isPending
      ? COPY.searching
      : search.isError && !search.data
        ? COPY.searchFailed
        : null;
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setLetters("");
      }}
      align="start"
      width="content"
      padded={false}
      label={COPY.pickSchool}
      className="fr:min-w-menu"
      trigger={
        <Button size="small" pending={busy} disabled={disabled}>
          {COPY.pickSchool}
        </Button>
      }
    >
      <Command
        label={COPY.pickSchool}
        shouldFilter={false}
        className="fr:outline-none"
      >
        <OptionSearch
          value={letters}
          onValueChange={setLetters}
          placeholder={COPY.findSchool}
        />
        <Command.List className={OPTION_LIST_CLASS}>
          {status ? (
            <p role="status" className={OPTION_EMPTY_CLASS}>
              {status}
            </p>
          ) : null}
          {items.map((school) => (
            <Command.Item
              key={school.id}
              value={school.id}
              onSelect={() => {
                setOpen(false);
                setLetters("");
                onPick(school);
              }}
              className={OPTION_ROW_CLASS}
            >
              <span className="fr:min-w-0 fr:flex-1">
                <span className="fr:block fr:truncate">{school.name}</span>
                <span className="fr:block fr:truncate fr:text-small fr:font-regular fr:text-text-faint">
                  {school.short_name}
                </span>
              </span>
            </Command.Item>
          ))}
        </Command.List>
      </Command>
    </Popover>
  );
}
