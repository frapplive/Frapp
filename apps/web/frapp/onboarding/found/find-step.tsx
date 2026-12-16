"use client";

import { useState } from "react";
import {
  DIRECTORY_MIN_QUERY_LENGTH,
  useChapterDirectorySearch,
  useDebouncedValue,
  type ChapterDirectoryResult,
} from "@repo/hooks";
import {
  choiceByHand,
  choiceFromDirectoryRow,
  directoryRowName,
  foundingChoiceIsComplete,
  type FoundingChoice,
} from "@repo/hooks/founding";
import { ARCHETYPES } from "@repo/org-archetypes";
import { timing } from "@repo/theme/tokens";
import { FOUND_WORDS } from "@repo/validation";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { Face } from "../../ui/face";
import { Field, SearchField, TextField } from "../../ui/field";
import { Picker, type PickerOption } from "../../ui/picker";
import { ErrorCard, Skeleton, SkeletonRow } from "../../ui/states";
import { House } from "../house";
import { JoinFrame, JoinHeading } from "../join/join-frame";
import { OtherLinkForm } from "../join/other-link-form";

type Mode =
  | { kind: "search" }
  | { kind: "on-frapp"; row: ChapterDirectoryResult }
  | { kind: "by-hand" };

const KIND_OPTIONS: readonly PickerOption<string>[] = Object.values(
  ARCHETYPES,
).map((archetype) => ({ value: archetype.key, label: archetype.label }));

/**
 * Find your chapter (`M-Found` 1): Frapp speaking in gold over the house's
 * dashed blueprint, a search of the chapter directory, and Not listed. A
 * row already on Frapp leads to joining it, never to founding a second
 * copy (#6562); "Not listed" describes the chapter by hand, which lands on
 * the same colour step.
 */
export function FindStep({
  previous,
  notice = null,
  onChoose,
}: {
  /** Why the founder is back here: the chapter opened while they picked. */
  notice?: string | null;
  /** The choice before this one, so a row picked over it undoes what it set. */
  previous: FoundingChoice | null;
  onChoose: (choice: FoundingChoice) => void;
}) {
  const [mode, setMode] = useState<Mode>({ kind: "search" });
  const [query, setQuery] = useState("");

  if (mode.kind === "on-frapp") {
    return (
      <OnFrappPanel row={mode.row} onBack={() => setMode({ kind: "search" })} />
    );
  }
  if (mode.kind === "by-hand") {
    return (
      <ByHandForm
        seed={query.trim()}
        onBack={() => setMode({ kind: "search" })}
        onNext={onChoose}
      />
    );
  }
  return (
    <JoinFrame
      label={FOUND_WORDS.findTitle}
      heading={
        <JoinHeading
          gold
          eyebrow={FOUND_WORDS.eyebrow}
          title={FOUND_WORDS.findTitle}
        />
      }
      house={(width) => <House state="blueprint" width={width} />}
      panel={
        <>
          {notice ? (
            <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
              {notice}
            </p>
          ) : null}
          <SearchResults
            query={query}
            onQuery={setQuery}
            onRow={(row) =>
              row.on_frapp
                ? setMode({ kind: "on-frapp", row })
                : onChoose(choiceFromDirectoryRow(row, previous))
            }
            onNotListed={() => setMode({ kind: "by-hand" })}
          />
        </>
      }
    />
  );
}

/**
 * The search and the directory's rows for what's typed, once it's long
 * enough to ask. The skeleton shows only before the first answer: after
 * that, typing more keeps the last answer on screen, dimmed in place while
 * the next one is on its way (P4.2), so the list and Not listed under it
 * never jump (#3436). The phone's `Results`.
 */
function SearchResults({
  query,
  onQuery,
  onRow,
  onNotListed,
}: {
  query: string;
  onQuery: (query: string) => void;
  onRow: (row: ChapterDirectoryResult) => void;
  onNotListed: () => void;
}) {
  const debounced = useDebouncedValue(query, timing.searchDebounce);
  const search = useChapterDirectorySearch(debounced);
  const trimmed = debounced.trim();
  const asked = trimmed.length >= DIRECTORY_MIN_QUERY_LENGTH;
  const rows = Array.isArray(search.data) ? search.data : [];
  // An earlier query's answer, kept while this one's is out.
  const stale = search.isPlaceholderData && search.isFetching;

  let results: React.ReactNode = null;
  if (asked && search.isError) {
    results = (
      <ErrorCard
        title={FOUND_WORDS.searchFailed}
        error={search.error}
        onRetry={() => void search.refetch()}
        retrying={search.isFetching}
      />
    );
  } else if (asked && search.isPending) {
    results = (
      <Skeleton
        label={FOUND_WORDS.searching}
        className="fr:overflow-hidden fr:rounded-group fr:border fr:border-line fr:bg-raised"
      >
        <div role="list" aria-hidden="true">
          <SkeletonRow lead="thing" />
          <SkeletonRow lead="thing" />
        </div>
      </Skeleton>
    );
  } else if (asked && rows.length === 0) {
    // An earlier query's empty answer says nothing about this one: the line
    // holds its place unseen until this query is answered.
    const unanswered = search.isPlaceholderData;
    results = (
      <p
        aria-hidden={unanswered || undefined}
        className={cn(
          "fr:m-0 fr:text-meta fr:text-text-muted",
          unanswered && "fr:invisible",
        )}
      >
        {FOUND_WORDS.nothingFound(trimmed)}
      </p>
    );
  } else if (asked) {
    results = (
      <ul
        aria-label={FOUND_WORDS.findTitle}
        aria-busy={stale}
        className={cn(
          "fr:m-0 fr:flex fr:list-none fr:flex-col fr:max-h-picker-list fr:overflow-y-auto fr:rounded-group fr:border fr:border-line fr:bg-raised fr:p-0",
          stale && "fr:opacity-in-flight",
        )}
      >
        {rows.map((row) => {
          const name = directoryRowName(row);
          return (
            <li key={row.id} className="fr:border-line fr:not-last:border-b">
              <button
                type="button"
                onClick={() => onRow(row)}
                className="fr:flex fr:w-full fr:cursor-pointer fr:items-center fr:gap-3 fr:bg-transparent fr:p-3 fr:text-left fr:transition-colors fr:hover:bg-fill-hover fr:focus-visible:bg-fill-hover fr:focus-visible:outline-none"
              >
                <Face
                  name={row.chapter_designation || row.org_name}
                  shape="thing"
                />
                <span className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col">
                  <span className="fr:truncate fr:text-label fr:font-semibold fr:text-text">
                    {name}
                  </span>
                  <span className="fr:truncate fr:text-meta fr:text-text-muted">
                    {FOUND_WORDS.rowLine(row.university, Boolean(row.on_frapp))}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <>
      <SearchField
        value={query}
        onChange={onQuery}
        label={FOUND_WORDS.findLabel}
        placeholder={FOUND_WORDS.findPlaceholder}
        autoFocus
      />
      {results}
      <Button
        variant="quiet"
        className="fr:self-start fr:border-transparent fr:bg-transparent"
        onClick={onNotListed}
      >
        {FOUND_WORDS.notListed}
      </Button>
    </>
  );
}

/**
 * A row already on Frapp: the chapter has one house, so the way in is a
 * brother's link. Paste a link opens it right here, as `/join` does.
 */
function OnFrappPanel({
  row,
  onBack,
}: {
  row: ChapterDirectoryResult;
  onBack: () => void;
}) {
  const [pasting, setPasting] = useState(false);
  const name = directoryRowName(row);
  return (
    <JoinFrame
      label={FOUND_WORDS.onFrappTitle(name)}
      heading={
        <JoinHeading
          gold
          eyebrow={FOUND_WORDS.eyebrow}
          title={FOUND_WORDS.onFrappTitle(name)}
        />
      }
      house={(width) => <House state="outline" width={width} />}
      panel={
        <>
          {/* Two sentences, so it wraps rather than sit on the heading's one line. */}
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">
            {FOUND_WORDS.onFrappLine}
          </p>
          {pasting ? (
            <OtherLinkForm autoFocus />
          ) : (
            <Button
              variant="main"
              className="fr:w-full"
              onClick={() => setPasting(true)}
            >
              {FOUND_WORDS.pasteLink}
            </Button>
          )}
          <Button
            variant="quiet"
            className="fr:w-full fr:border-transparent fr:bg-transparent"
            onClick={onBack}
          >
            {FOUND_WORDS.backToSearch}
          </Button>
        </>
      }
    />
  );
}

/** Not listed: the organization, its chapter (optional), the school, and its kind. */
function ByHandForm({
  seed,
  onBack,
  onNext,
}: {
  seed: string;
  onBack: () => void;
  onNext: (choice: FoundingChoice) => void;
}) {
  const [org, setOrg] = useState(seed);
  const [chapter, setChapter] = useState("");
  const [school, setSchool] = useState("");
  const [kind, setKind] = useState<string>(ARCHETYPES.ifc.key);
  const choice = choiceByHand({ org, chapter, school, archetype: kind });
  const complete = foundingChoiceIsComplete(choice);
  return (
    <JoinFrame
      label={FOUND_WORDS.byHandTitle}
      heading={
        <JoinHeading
          gold
          eyebrow={FOUND_WORDS.eyebrow}
          title={FOUND_WORDS.byHandTitle}
          line={FOUND_WORDS.byHandLine}
        />
      }
      house={(width) => <House state="blueprint" width={width} />}
      panel={
        <form
          noValidate
          className="fr:flex fr:flex-col fr:gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (complete) onNext(choice);
          }}
        >
          <Field label={FOUND_WORDS.orgLabel}>
            <TextField
              value={org}
              autoFocus
              placeholder={FOUND_WORDS.orgPlaceholder}
              onChange={(event) => setOrg(event.target.value)}
            />
          </Field>
          <Field label={FOUND_WORDS.chapterLabel}>
            <TextField
              value={chapter}
              placeholder={FOUND_WORDS.chapterPlaceholder}
              onChange={(event) => setChapter(event.target.value)}
            />
          </Field>
          <Field label={FOUND_WORDS.schoolLabel}>
            <TextField
              value={school}
              placeholder={FOUND_WORDS.schoolPlaceholder}
              onChange={(event) => setSchool(event.target.value)}
            />
          </Field>
          <Field label={FOUND_WORDS.kindLabel}>
            <Picker
              value={kind}
              options={KIND_OPTIONS}
              onChange={setKind}
              size="small"
              className="fr:self-start"
            />
          </Field>
          <Button
            type="submit"
            variant="main"
            className="fr:w-full"
            disabled={!complete}
          >
            {FOUND_WORDS.next}
          </Button>
          <Button
            variant="quiet"
            className="fr:w-full fr:border-transparent fr:bg-transparent"
            onClick={onBack}
          >
            {FOUND_WORDS.backToSearch}
          </Button>
        </form>
      }
    />
  );
}
