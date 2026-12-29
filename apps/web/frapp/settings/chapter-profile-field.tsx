"use client";

import type { ReactNode } from "react";
import {
  CHAPTER_PROFILE_WORDS as WORDS,
  type ChapterProfileSettings,
} from "@repo/hooks";
import { ViewOnly } from "@repo/ui/web/locked";
import { Group } from "@repo/ui/web/group";
import { RadioGroup, RadioRow } from "@repo/ui/web/radio";
import { Row } from "@repo/ui/web/row";
import { ErrorCard } from "@repo/ui/web/error-card";
import {
  Skeleton,
  SkeletonControl,
  SkeletonWords,
} from "@repo/ui/web/skeleton";
import { Symbol } from "@repo/ui/web/symbol";
import { SkeletonSection } from "./skeleton-section";

/**
 * Chapter profile's own parts, shared by its pages: the config read's
 * states, a pick of one, the read-only line, a row's chevron. Its fields
 * that save on their own are `SavedField` (`./saved-field`).
 */

/**
 * The part of a page that reads the chapter's config (`GET
 * /v1/chapters/{id}/config`): its loaded shape while the read is out, and the
 * failure with Try again in its place, so a failed read never reads as empty.
 */
export function ConfigGate({
  settings,
  bars = <SkeletonSection headed={false} rows={3} />,
  children,
}: {
  settings: ChapterProfileSettings;
  /** The shape of what it becomes. */
  bars?: ReactNode;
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
    <Skeleton
      label={WORDS.configLoading}
      className="fr:flex fr:flex-col fr:gap-6"
    >
      {bars}
    </Skeleton>
  );
}

/** A field that is loading: its label over its control. */
export function SkeletonField() {
  return (
    <div className="fr:flex fr:flex-col fr:gap-1.5">
      <SkeletonWords width="short" size="label" />
      <SkeletonControl />
    </div>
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
                <Symbol name="check" size="regular" />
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
