"use client";

import { Command } from "cmdk";
import { useId, useState } from "react";
import { RESOURCES_WORDS } from "@repo/hooks";
import { ACCESS_WORDS } from "@repo/hooks/resource-access";
import {
  useLinkFilingPicker,
  type LinkFilingPlace,
} from "@repo/hooks/link-filing";
import type { GoogleDriveLinkFiling } from "@repo/hooks/use-google-drive-links";
import {
  ASK_LINK_WORDS,
  CONTROL_WORDS,
  LINK_FILING_WORDS,
} from "@repo/validation";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { IconButton } from "../ui/icon-button";
import {
  OPTION_EMPTY_CLASS,
  OPTION_GROUP_CLASS,
  OPTION_LIST_CLASS,
  OPTION_ROW_CLASS,
  OPTION_ROW_PICKED_CLASS,
  OPTION_SEARCH_CLASS,
} from "../ui/picker";
import { pressAttributes } from "../ui/press-name";
import { Group, RadioGroup, RadioRow } from "../ui/row";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { S } from "../ui/symbol";

/**
 * Add to Documents' picker, in the popover its button opens (#8555, Paul
 * 2026-12-21: "defo need a "suggested" option pre highlighted and a search.
 * and we need to think about sharing perms when that comes"). The folder
 * that fits is already picked, each folder says who can see it, and the line
 * over Add says who will see this file before it is pressed. Who can see
 * opens over the list and narrows this file alone. What it holds and says is
 * `useLinkFilingPicker`'s, which the phone's sheet draws too.
 */
export function LinkFilingPanel({
  link,
  filing,
  onAdded,
  onFailed,
}: {
  link: string;
  filing: GoogleDriveLinkFiling;
  onAdded: (document: { id: string; title: string }, line: string) => void;
  onFailed: (reason: string) => void;
}) {
  const picker = useLinkFilingPicker({ link, filing, onAdded, onFailed });
  const [choosingWho, setChoosingWho] = useState(false);
  const noteId = useId();

  if (picker.state === "failed") {
    return (
      <ErrorCard
        title={RESOURCES_WORDS.cantLoad}
        onRetry={picker.retry}
        className="fr:m-2"
      />
    );
  }
  if (picker.state === "loading") {
    return (
      <div className="fr:p-2">
        <Skeleton label={ASK_LINK_WORDS.addToDocuments}>
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
        </Skeleton>
      </div>
    );
  }
  if (choosingWho) {
    return <WhoCanSee picker={picker} onBack={() => setChoosingWho(false)} />;
  }

  const { note } = picker;
  const row = (place: LinkFilingPlace) => {
    const picked = picker.isChosen(place);
    return (
      <Command.Item
        key={place.key}
        value={place.key}
        onSelect={() => picker.choose(place)}
        {...pressAttributes("link-filing: folder")}
        className={picked ? OPTION_ROW_PICKED_CLASS : OPTION_ROW_CLASS}
      >
        {place.name === null ? (
          <S.home aria-hidden="true" className={LEAD_CLASS} />
        ) : (
          <S.folder aria-hidden="true" className={LEAD_CLASS} />
        )}
        <span className="fr:min-w-0 fr:flex-1">
          <span className="fr:block fr:truncate">{place.label}</span>
          <span className="fr:block fr:truncate fr:text-small fr:font-regular fr:text-text-muted">
            {place.meta}
          </span>
        </span>
        {picked ? (
          <>
            <S.check
              aria-hidden="true"
              className="fr:size-icon-small fr:shrink-0"
            />
            <span className="fr:sr-only">, chosen</span>
          </>
        ) : null}
      </Command.Item>
    );
  };

  return (
    // Its parts are the popover's own column, so in a short window the folders
    // give way and Add stays in view.
    <div className="fr:contents">
      <h3 className="fr:m-0 fr:shrink-0 fr:px-control-inset fr:pt-3 fr:text-label fr:font-bold">
        {ASK_LINK_WORDS.addToDocuments}
      </h3>
      <Command
        shouldFilter={false}
        loop
        label={RESOURCES_WORDS.searchFolders}
        defaultValue={filing.suggested_folder_id ?? undefined}
        className="fr:contents"
      >
        <Command.Input
          autoFocus
          value={picker.query}
          onValueChange={picker.setQuery}
          placeholder={RESOURCES_WORDS.searchFolders}
          className={cn("fr:shrink-0", OPTION_SEARCH_CLASS)}
        />
        <Command.List className={cn("fr:min-h-14", OPTION_LIST_CLASS)}>
          {picker.noMatch ? (
            <p role="status" className={cn("fr:m-0", OPTION_EMPTY_CLASS)}>
              {RESOURCES_WORDS.noFolderMatches}
            </p>
          ) : null}
          {picker.sections.map((section) =>
            section.title === null ? (
              section.places.map(row)
            ) : (
              <Command.Group
                key={section.title}
                heading={section.title}
                className={OPTION_GROUP_CLASS}
              >
                {section.places.map(row)}
              </Command.Group>
            ),
          )}
        </Command.List>
      </Command>
      <div className="fr:flex fr:shrink-0 fr:flex-col fr:items-start fr:gap-2.5 fr:border-t fr:border-line fr:px-1.5 fr:pt-1.5 fr:pb-3.5">
        {picker.whoOptions.length > 1 ? (
          <button
            type="button"
            {...pressAttributes("link-filing: who can see")}
            onClick={() => setChoosingWho(true)}
            className={cn(
              "fr:flex fr:min-h-menu-row fr:w-full fr:cursor-pointer fr:items-center fr:gap-2.5 fr:rounded-tile fr:border-0 fr:bg-transparent fr:px-2.5 fr:py-1.5 fr:font-sans fr:text-label fr:text-text fr:transition-colors fr:hover:bg-fill-hover",
              FOCUS_CLASS,
            )}
          >
            <S.viewAs aria-hidden="true" className={LEAD_CLASS} />
            <span className="fr:shrink-0 fr:font-medium">
              {ACCESS_WORDS.fileTitle}
            </span>
            <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:text-right fr:text-text-muted">
              {picker.whoValue}
            </span>
            <S.open
              aria-hidden="true"
              className="fr:size-icon-small fr:shrink-0 fr:text-text-muted"
            />
          </button>
        ) : null}
        {note ? (
          <p
            id={noteId}
            aria-live="polite"
            className={cn(
              "fr:m-0 fr:flex fr:gap-2 fr:px-2.5 fr:text-meta",
              note.warns ? "fr:text-warn" : "fr:text-text-muted",
            )}
          >
            {note.warns ? (
              <S.problem
                aria-hidden="true"
                className="fr:mt-0.5 fr:size-icon-small fr:shrink-0"
              />
            ) : null}
            {note.text}
          </p>
        ) : null}
        <span className="fr:px-2.5">
          <Button
            variant="main"
            size="small"
            track="link-filing: add"
            unmet={picker.unmet}
            pending={picker.pending}
            aria-describedby={note ? noteId : undefined}
            onClick={picker.submit}
          >
            {LINK_FILING_WORDS.add}
          </Button>
        </span>
      </div>
    </div>
  );
}

const LEAD_CLASS = "fr:size-icon fr:shrink-0 fr:text-text-muted";

const focusStep = (step: HTMLElement | null) => step?.focus();

/** Who can see this one file, over the folders, with the way back to them. */
function WhoCanSee({
  picker,
  onBack,
}: {
  picker: ReturnType<typeof useLinkFilingPicker>;
  onBack: () => void;
}) {
  return (
    // The step takes the focus, not Back: focused, Back would open its hover
    // word over the first choice.
    <div
      ref={focusStep}
      tabIndex={-1}
      role="group"
      aria-label={ACCESS_WORDS.fileTitle}
      className="fr:flex fr:flex-col fr:gap-3 fr:p-2.5 fr:outline-none"
    >
      <div className="fr:flex fr:items-center fr:gap-1">
        <IconButton
          size="small"
          label={CONTROL_WORDS.back}
          track="link-filing: back"
          onClick={onBack}
        >
          <S.back aria-hidden="true" />
        </IconButton>
        <h3 className="fr:m-0 fr:text-label fr:font-bold">
          {ACCESS_WORDS.fileTitle}
        </h3>
      </div>
      <RadioGroup
        value={picker.who}
        onChange={picker.setWho}
        label={ACCESS_WORDS.fileTitle}
      >
        {picker.whoOptions.map(({ value, label, line }) => (
          <RadioRow key={value} value={value} title={label} meta={line} />
        ))}
      </RadioGroup>
      {picker.who === "roles" ? (
        <Group className="fr:px-4 fr:py-3">
          <div className="fr:flex fr:max-h-picker-list fr:flex-col fr:gap-3 fr:overflow-y-auto">
            {picker.roleOptions.map((option) => (
              <Checkbox
                key={option.entry}
                track="link-filing: role"
                checked={picker.roles.isPicked(option.entry)}
                disabled={picker.roles.isFixed(option.entry)}
                onCheckedChange={(on) =>
                  picker.roles.setPicked(option.entry, on)
                }
              >
                {option.name}
              </Checkbox>
            ))}
          </div>
        </Group>
      ) : null}
    </div>
  );
}
