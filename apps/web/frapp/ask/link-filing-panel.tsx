"use client";

import { useId, useState } from "react";
import { RESOURCES_WORDS } from "@repo/hooks";
import { ACCESS_WORDS } from "@repo/hooks/resource-access";
import {
  useLinkFilingPicker,
  type LinkFilingPlace,
} from "@repo/hooks/link-filing";
import {
  ASK_LINK_WORDS,
  CONTROL_WORDS,
  LINK_FILING_WORDS,
} from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Checkbox } from "@repo/ui/web/checkbox";
import { cn } from "../ui/cn";
import { IconButton } from "@repo/ui/web/icon-button";
import { menuRowClass } from "@repo/ui/web/menu-row";
import {
  Option,
  OptionGroup,
  OptionList,
  OptionNote,
} from "@repo/ui/web/option-list";
import { pressAttributes } from "@repo/ui/web/press-name";
import { Group } from "@repo/ui/web/group";
import { RadioGroup, RadioRow } from "@repo/ui/web/radio";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { RowArrow } from "@repo/ui/web/row";
import { Symbol } from "@repo/ui/web/symbol";

/**
 * Add to Documents' picker, in the popover its button opens (#8555, Paul
 * 2026-12-21: "defo need a "suggested" option pre highlighted and a search.
 * and we need to think about sharing perms when that comes"). The folder
 * that fits is already picked, each folder says who can see it, and the line
 * over Add says who will see this file before it is pressed. Permissions
 * opens over the list and narrows this file alone. What it holds and says is
 * `useLinkFilingPicker`'s, which the phone's sheet draws too.
 */
export function LinkFilingPanel(
  ask: Parameters<typeof useLinkFilingPicker>[0],
) {
  const picker = useLinkFilingPicker(ask);
  const [choosingWho, setChoosingWho] = useState(false);
  const noteId = useId();

  if (picker.state === "failed") {
    return (
      <div className="fr:m-2">
        <ErrorCard title={RESOURCES_WORDS.cantLoad} onRetry={picker.retry} />
      </div>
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
    return (
      <FilePermissions picker={picker} onBack={() => setChoosingWho(false)} />
    );
  }

  const { note } = picker;
  const row = (place: LinkFilingPlace) => {
    const picked = picker.isChosen(place);
    return (
      <Option
        key={place.key}
        value={place.key}
        onPick={() => picker.choose(place)}
        track="link-filing: folder"
        icon={place.name === null ? "home" : "folder"}
        label={place.label}
        detail={place.meta}
        checked={picked}
        spoken={picked ? ", chosen" : undefined}
      />
    );
  };

  return (
    // Its parts are the popover's own column, so in a short window the folders
    // give way and Add stays in view.
    <div className="fr:contents">
      <h3 className="fr:m-0 fr:shrink-0 fr:px-control-inset fr:pt-3 fr:text-label fr:font-bold">
        {ASK_LINK_WORDS.addToDocuments}
      </h3>
      <OptionList
        label={RESOURCES_WORDS.searchFolders}
        startsAt={ask.filing?.suggested_folder_id ?? undefined}
        loop
        height="gives"
        search={{
          value: picker.query,
          onChange: picker.setQuery,
          placeholder: RESOURCES_WORDS.searchFolders,
          autoFocus: true,
        }}
      >
        {picker.noMatch ? (
          <OptionNote line={RESOURCES_WORDS.noFolderMatches} />
        ) : null}
        {picker.sections.map((section) => (
          <OptionGroup key={section.title ?? ""} heading={section.title}>
            {section.places.map(row)}
          </OptionGroup>
        ))}
      </OptionList>
      <div className="fr:flex fr:shrink-0 fr:flex-col fr:items-start fr:gap-2.5 fr:border-t fr:border-line fr:px-1.5 fr:pt-1.5 fr:pb-3.5">
        {picker.whoOptions.length > 1 ? (
          <button
            type="button"
            {...pressAttributes("link-filing: permissions")}
            onClick={() => setChoosingWho(true)}
            className={menuRowClass({ hovers: true }, "fr:w-full")}
          >
            <Symbol
              name="viewAs"
              size="regular"
              className="fr:text-text-muted"
            />
            <span className="fr:shrink-0 fr:font-medium">
              {ACCESS_WORDS.title}
            </span>
            <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:text-right fr:text-text-muted">
              {picker.whoValue}
            </span>
            <RowArrow />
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
              <Symbol name="problem" size="small" className="fr:mt-0.5" />
            ) : null}
            {note.text}
          </p>
        ) : null}
        <span className="fr:px-2.5">
          <Button
            label={LINK_FILING_WORDS.add}
            variant="main"
            size="small"
            track="link-filing: add"
            unmet={picker.unmet}
            pending={picker.pending}
            aria-describedby={note ? noteId : undefined}
            onClick={picker.submit}
          />
        </span>
      </div>
    </div>
  );
}

const focusStep = (step: HTMLElement | null) => step?.focus();

/** This one file's Permissions, over the folders, with the way back to them. */
function FilePermissions({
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
      aria-label={ACCESS_WORDS.title}
      className="fr:flex fr:flex-col fr:gap-3 fr:p-2.5 fr:outline-none"
    >
      <div className="fr:flex fr:items-center fr:gap-1">
        <IconButton
          symbol="back"
          size="small"
          label={CONTROL_WORDS.back}
          track="link-filing: back"
          onClick={onBack}
        />
        <h3 className="fr:m-0 fr:text-label fr:font-bold">
          {ACCESS_WORDS.title}
        </h3>
      </div>
      <RadioGroup
        value={picker.who}
        onChange={picker.setWho}
        label={ACCESS_WORDS.title}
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
