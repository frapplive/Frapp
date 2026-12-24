"use client";

import type { CSSProperties } from "react";
import {
  foundingSetupRowWords,
  type FoundingSetupRow,
} from "@repo/hooks/founding-setup";
import { FOUND_WORDS } from "@repo/validation";
import { ChapterMark } from "../../shell/chapter-mark";
import { Face } from "../../ui/face";
import { Group, Row } from "../../ui/row";
import { Spinner } from "../../ui/spinner";
import { S } from "../../ui/symbol";
import { Window } from "../../ui/window";
import { Arriving } from "../arriving";

/**
 * The chapter being set up, on web (#8311): what the founder watches
 * between Open <chapter> and the open house. The chapter's mark, its name
 * and its school, then what it now has, one row at a time: the founder as
 * President, its channels, the invite link (`useFoundingSetup` decides the
 * rows and when the page moves on). The phone's `setup-step.tsx`.
 *
 * It asks nothing and offers nothing to press, and it leaves by itself. The
 * column hangs from the top, never centred on its own height, so a row
 * arriving moves nothing above it; each row fades up into the place it
 * keeps, and a row's mark changes in room it already has.
 */
export function SetupScreen({
  chapterName,
  school,
  mark,
  accent,
  founderPhoto,
  rows,
}: {
  chapterName: string;
  school: string;
  mark: {
    name: string;
    branding: Record<string, unknown>;
    logoUrl: string | null;
  };
  /**
   * The colour picked on the step before, not the active chapter's: the
   * chapter becomes the active one partway through, and the mark must not
   * change colour under the founder's eyes.
   */
  accent: CSSProperties | undefined;
  founderPhoto: string | null;
  rows: readonly FoundingSetupRow[];
}) {
  return (
    <Window accent={accent}>
      <main
        aria-label={FOUND_WORDS.settingUp(chapterName)}
        data-slot="setup-screen"
        className="fr:relative fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:items-center fr:overflow-y-auto fr:pt-16"
      >
        <div className="fr:flex fr:w-dialog fr:max-w-full fr:flex-col fr:gap-6">
          <div className="fr:flex fr:flex-col fr:items-center fr:gap-3 fr:text-center">
            <ChapterMark {...mark} size="large" />
            <div className="fr:flex fr:flex-col fr:gap-1">
              <h1 className="fr:m-0 fr:text-display fr:font-bold fr:text-text">
                {chapterName}
              </h1>
              {school ? (
                <p className="fr:m-0 fr:text-body fr:text-text-muted">
                  {school}
                </p>
              ) : null}
            </div>
          </div>
          <Group aria-live="polite">
            {rows.map((row) => (
              // The rule between rows is the wrapper's: each row is the
              // first child of its own.
              <Arriving
                key={row.key}
                className="fr:border-t fr:border-line fr:first:border-t-0"
              >
                <SetupRow row={row} founderPhoto={founderPhoto} />
              </Arriving>
            ))}
          </Group>
        </div>
      </main>
    </Window>
  );
}

function SetupRow({
  row,
  founderPhoto,
}: {
  row: FoundingSetupRow;
  founderPhoto: string | null;
}) {
  const { title, meta } = foundingSetupRowWords(row);
  const Glyph = row.kind === "link" ? S.link : S.channel;
  return (
    <Row
      lead={
        row.kind === "founder" ? (
          <Face name={row.name} src={founderPhoto} />
        ) : (
          <Face name={null} shape="thing">
            <Glyph aria-hidden="true" className="fr:size-icon-small" />
          </Face>
        )
      }
      title={title}
      meta={meta}
      trailing={
        // Each mark is the icon's size, so it changes where it stands.
        <span
          data-state={row.state}
          className="fr:grid fr:size-icon fr:shrink-0 fr:place-items-center"
        >
          {row.state === "done" ? (
            <S.done aria-hidden="true" className="fr:size-icon fr:text-ok" />
          ) : row.state === "doing" ? (
            <Spinner />
          ) : null}
          <span className="fr:sr-only">
            {FOUND_WORDS.setupState[row.state]}
          </span>
        </span>
      }
    />
  );
}
