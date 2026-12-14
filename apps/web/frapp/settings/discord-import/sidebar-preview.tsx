"use client";

import { useId } from "react";
import {
  PREVIEW_ROWS,
  type PreviewSection,
} from "@repo/hooks/discord-import/sidebar-groups";
import { Group, Row } from "../../ui/row";
import { SectionHeader } from "../../ui/section-header";
import { S } from "../../ui/symbol";

const PREVIEW_WORDS = {
  title: "What chat will look like",
  line: "The new channels, as the chat sidebar will list them. Merged channels stay where they are.",
  noGroup: "Channels",
  private: "Private: ",
  more: (count: number) => `and ${count} more`,
} as const;

/**
 * What chat will look like: the channels the import makes, in the sections
 * the chat sidebar will draw them under, with the same marks (a lock for a
 * channel the whole chapter can't read, `#` otherwise). It re-groups as the
 * admin keeps or drops categories, names channels, or skips them. The
 * chapter's own channels, and the ones a merge lands in, are already in chat
 * and stay where they are, so they aren't listed. The new look of
 * `components/discord-import/sidebar-preview.tsx`.
 */
export function SidebarPreview({ sections }: { sections: PreviewSection[] }) {
  if (sections.length === 0) return null;
  return (
    <section className="fr:flex fr:flex-col fr:gap-3">
      <div className="fr:flex fr:flex-col fr:gap-1">
        <SectionHeader title={PREVIEW_WORDS.title} />
        <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
          {PREVIEW_WORDS.line}
        </p>
      </div>
      {sections.map((section) => (
        <PreviewGroup key={section.key} section={section} />
      ))}
    </section>
  );
}

function PreviewGroup({ section }: { section: PreviewSection }) {
  const labelId = useId();
  const name = section.group ?? PREVIEW_WORDS.noGroup;
  const shown = section.channels.slice(0, PREVIEW_ROWS);
  const more = section.channels.length - shown.length;
  return (
    <div className="fr:flex fr:min-w-0 fr:flex-col fr:gap-1">
      <p
        id={labelId}
        className="fr:m-0 fr:truncate fr:px-1 fr:text-meta fr:font-semibold fr:text-text-faint"
      >
        {name}
      </p>
      <Group aria-labelledby={labelId}>
        {/* By place: two Discord channels can share a new name and land
            as two rows that differ only in who reads them. */}
        {shown.map((channel, index) => (
          <Row
            key={`${index}:${channel.name}`}
            size="compact"
            lead={
              channel.locked ? (
                <>
                  <S.lock
                    aria-hidden="true"
                    className="fr:size-icon-small fr:text-text-faint"
                  />
                  <span className="fr:sr-only">{PREVIEW_WORDS.private}</span>
                </>
              ) : (
                <S.channel
                  aria-hidden="true"
                  className="fr:size-icon-small fr:text-text-faint"
                />
              )
            }
            title={channel.name}
          />
        ))}
        {more > 0 ? (
          <div
            role="listitem"
            className="fr:border-t fr:border-line fr:px-control-inset fr:py-2 fr:text-meta fr:text-text-muted"
          >
            {PREVIEW_WORDS.more(more)}
          </div>
        ) : null}
      </Group>
    </div>
  );
}
