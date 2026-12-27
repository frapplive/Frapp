"use client";

import Link from "next/link";
import {
  recordMentionShown,
  useNowDate,
  useRecordMention,
  type LinkedMentionKind,
} from "@repo/hooks";
import { frappLinkWebHref } from "@repo/validation";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { useOpaqueFill } from "./on-accent";
import { Symbol } from "@repo/ui/web/symbol";

/**
 * An event or a document a message links, as a pill in its words (R6Composer,
 * "Linking an event, task or document": "It lands in the message as a pill";
 * #6843), `TaskPill`'s twin: the plus's symbol for the kind, the name, then
 * the event's day or "Document" (`recordMentionShown`, which the phone's pill
 * reads too). The body holds only the record's token, so each reader asks
 * for the name (`useRecordMention`), and a reader who can't open the record
 * reads "an event" or "a document", which opens nothing. One they can open
 * opens where a Frapp link to it does: the event's sheet, or the document in
 * the viewer.
 */
export function RecordPill({
  kind,
  id,
}: {
  kind: LinkedMentionKind;
  id: string;
}) {
  const read = useRecordMention({ kind, id });
  const shown = recordMentionShown(kind, read.data, useNowDate());
  const symbol = kind === "event" ? "calendar" : "document";
  const opaque = useOpaqueFill();
  const body = (
    <>
      <Symbol
        name={symbol}
        size="small"
        className="fr:mr-1 fr:inline fr:align-text-bottom"
      />
      <span>{shown.title}</span>
      {shown.fact ? (
        <span className="fr:font-regular fr:text-text-faint">
          {/* A non-breaking space before "·", so a line never starts on it,
              and the fact's own spaces hold it together, as the task's
              pill does. */}
          {`\u00a0· ${shown.fact.replace(/ /g, "\u00a0")}`}
        </span>
      ) : null}
    </>
  );
  const pillClass = cn(
    "fr:rounded-chip fr:box-decoration-clone fr:px-1.5 fr:py-0.5 fr:font-semibold fr:no-underline",
    // Opaque over a chat background and on the viewer's own bubble, as the
    // task's pill is (`useOpaqueFill`).
    opaque ? "fr:bg-raised" : "fr:bg-fill-active",
    shown.muted ? "fr:text-text-muted" : "fr:text-text",
  );
  if (!shown.opens) {
    return (
      <span className={pillClass} data-record-mention={kind}>
        {body}
      </span>
    );
  }
  return (
    <Link
      href={frappLinkWebHref(
        kind === "event"
          ? { kind, id, event_id: id }
          : { kind, id, document_id: id },
      )}
      data-record-mention={kind}
      className={cn(pillClass, FOCUS_CLASS)}
    >
      {body}
    </Link>
  );
}
