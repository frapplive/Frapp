"use client";

import { Check, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import {
  CHAPTER_PROFILE_WORDS as WORDS,
  type ChapterProfileSettings,
} from "@repo/hooks";
import { ViewOnly } from "../ui/locked";
import { Group, RadioGroup, RadioRow, Row } from "../ui/row";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";

/**
 * Chapter profile's own parts, shared by its pages: the config read's
 * states, a pick of one, the read-only line, a row's chevron. Its fields
 * that save on their own are `SavedField` (`./saved-field`).
 */

/**
 * The part of a page that reads the chapter's config (`GET
 * /v1/chapters/{id}/config`): its rows in their loaded shape while the read
 * is out, and the failure with Try again in their place, so a failed read
 * never reads as empty.
 */
export function ConfigGate({
  settings,
  rows = 3,
  children,
}: {
  settings: ChapterProfileSettings;
  rows?: number;
  children: ReactNode;
}) {
  const config = settings.configQuery;
  if (config.data) return <>{children}</>;
  if (config.isError) {
    return (
      <ErrorCard
        title={WORDS.configLoadFailed}
        error={config.error}
        onRetry={() => void config.refetch()}
        retrying={config.isFetching}
      />
    );
  }
  return (
    <Skeleton label={WORDS.configLoadFailed}>
      <Group>
        {Array.from({ length: rows }, (_, index) => (
          <SkeletonRow key={index} lead="none" size="compact" />
        ))}
      </Group>
    </Skeleton>
  );
}

/**
 * Over a page the viewer's role can only read: "View only" with a lock,
 * whose word says what, never which key. Its fields are facts, not greyed
 * controls (`SavedField`'s `locked`).
 */
export function ReadOnlyLine({ why = WORDS.readOnly }: { why?: string }) {
  return (
    <div className="fr:flex fr:justify-end fr:px-1">
      <ViewOnly why={why} />
    </div>
  );
}

/**
 * Pick one of a few, saved the moment it is picked: a radio group for who
 * may change it, and the same rows with the current one checked for who
 * may only read it.
 */
export function Choices<T extends string>({
  label,
  value,
  options,
  editable,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; title: string; meta?: string }[];
  editable: boolean;
  onChange: (value: T) => void;
}) {
  if (!editable) {
    return (
      <Group aria-label={label}>
        {options.map((option) => (
          <Row
            key={option.value}
            title={option.title}
            meta={option.meta}
            current={option.value === value}
            trailing={
              option.value === value ? (
                <Check aria-hidden="true" className="fr:size-icon" />
              ) : null
            }
          />
        ))}
      </Group>
    );
  }
  return (
    <RadioGroup label={label} value={value} onChange={onChange}>
      {options.map((option) => (
        <RadioRow
          key={option.value}
          value={option.value}
          title={option.title}
          meta={option.meta}
        />
      ))}
    </RadioGroup>
  );
}

/** A row's chevron: it opens a page of its own. */
export function Opens() {
  return (
    <ChevronRight
      aria-hidden="true"
      className="fr:size-icon-small fr:text-text-faint"
    />
  );
}
