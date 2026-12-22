"use client";

import {
  useId,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { fileKind } from "@repo/hooks/document-library";
import { EVENT_ATTACHMENT_WORDS } from "@repo/hooks/event-attachment-words";
import {
  useAttachPicker,
  type EventAttachments,
} from "@repo/hooks/event-attachments";
import {
  FRAPP_LINK_COPY,
  FRAPP_LINK_TITLE_MAX,
  frappLinkKey,
} from "@repo/validation";
import { ownOrigins } from "../chat/own-link";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Field, SearchField, TextField } from "../ui/field";
import { MENU_ITEM_CLASS, MENU_SEPARATOR_CLASS } from "../ui/menu";
import { pressAttributes } from "../ui/press-name";
import { scrollWithin } from "../ui/scroll-within";
import { EmptyLine } from "../ui/states";
import { S } from "../ui/symbol";
import { AttachmentLead } from "./attachment-lead";
import type { EventFile } from "./send-event-file";

/** One thing the panel can attach, and what a press or Enter does. */
type Line = {
  key: string;
  lead: ReactNode;
  title: string;
  detail?: string;
  track: string;
  take: () => void;
};

/**
 * What Attach opens under itself (#7974): one field that searches the
 * chapter's files, minutes and events and takes a pasted address, Upload a
 * file, and what is recent, as Linear's and Notion's own link boxes do. The
 * focus stays in the field: the lit line is what Enter takes, and Up and
 * Down move the light. An address that isn't in Frapp asks for a name.
 */
export function AttachPanel({
  attachments,
  eventId,
  onUpload,
  onDone,
}: {
  attachments: EventAttachments<EventFile>;
  eventId: string;
  /** Opens this computer's own file picker. */
  onUpload: () => void;
  onDone: () => void;
}) {
  const [typed, setTyped] = useState("");
  const [at, setAt] = useState(0);
  const listId = useId();
  const picker = useAttachPicker(typed, {
    open: true,
    eventId,
    links: attachments.links,
    origins: ownOrigins(),
  });

  const upload: Line = {
    key: "upload",
    lead: (
      <span className="fr:grid fr:size-face-small fr:place-items-center fr:[&>svg]:size-icon">
        <S.upload aria-hidden="true" />
      </span>
    ),
    title: EVENT_ATTACHMENT_WORDS.uploadFile,
    track: "Attach: upload a file",
    take: () => {
      onUpload();
      onDone();
    },
  };
  const records =
    picker.kind === "list"
      ? picker.options.map(({ record, detail }): Line => ({
          key: frappLinkKey(record.target),
          lead: (
            <AttachmentLead
              kind={record.kind}
              file={
                record.kind === "document"
                  ? fileKind({ content_type: record.contentType ?? null })
                  : null
              }
              size="small"
            />
          ),
          title: record.kind === "message" ? `#${record.name}` : record.name,
          detail,
          track: `Attach: ${record.kind}`,
          take: () => {
            attachments.attachRecord(record);
            onDone();
          },
        }))
      : [];
  const uploads = typed.trim() || !attachments.takesFiles ? [] : [upload];
  const lines = [...uploads, ...records];
  const lit = lines.length === 0 ? null : Math.min(at, lines.length - 1);
  const lineId = (index: number) => `${listId}-${index}`;

  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    // An input method's Enter finishes the word; it picks nothing.
    if (event.nativeEvent.isComposing || lit === null) return;
    if (event.key === "Enter") {
      event.preventDefault();
      lines[lit]!.take();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = Math.max(
        0,
        Math.min(lines.length - 1, lit + (event.key === "ArrowDown" ? 1 : -1)),
      );
      setAt(next);
      scrollWithin(document.getElementById(lineId(next)));
    }
  };
  const line = (one: Line, index: number) => (
    <PanelLine
      key={one.key}
      id={lineId(index)}
      line={one}
      lit={index === lit}
      onLight={() => setAt(index)}
    />
  );

  return (
    <div className="fr:flex fr:min-h-0 fr:flex-col fr:gap-2">
      <SearchField
        size="base"
        autoFocus
        label={FRAPP_LINK_COPY.pickerPlaceholder}
        placeholder={FRAPP_LINK_COPY.pickerPlaceholder}
        value={typed}
        onChange={(next) => {
          setTyped(next);
          setAt(0);
        }}
        onKeyDown={keys}
        controls={listId}
        activeDescendant={lit === null ? undefined : lineId(lit)}
      />
      {picker.kind === "web" ? (
        <WebLink
          key={picker.url}
          host={picker.host}
          unmet={picker.unmet}
          onAttach={(name) => {
            attachments.attachWeb(picker.url, name);
            onDone();
          }}
        />
      ) : picker.kind === "problem" ? (
        <EmptyLine>{picker.line}</EmptyLine>
      ) : (
        <>
          {lines.length > 0 ? (
            <div
              id={listId}
              role="listbox"
              aria-label={FRAPP_LINK_COPY.attach}
              className="fr:flex fr:max-h-popover fr:min-h-0 fr:shrink fr:flex-col fr:overflow-y-auto"
            >
              {uploads.map(line)}
              {uploads.length > 0 && records.length > 0 ? (
                <div aria-hidden="true" className={MENU_SEPARATOR_CLASS} />
              ) : null}
              {picker.heading ? (
                <p
                  role="presentation"
                  className="fr:m-0 fr:px-2.5 fr:pt-1 fr:pb-1 fr:text-meta fr:text-text-muted"
                >
                  {picker.heading}
                </p>
              ) : null}
              {records.map((one, index) => line(one, uploads.length + index))}
            </div>
          ) : null}
          {picker.line ? <EmptyLine>{picker.line}</EmptyLine> : null}
        </>
      )}
    </div>
  );
}

function PanelLine({
  id,
  line,
  lit,
  onLight,
}: {
  id: string;
  line: Line;
  lit: boolean;
  onLight: () => void;
}) {
  return (
    <button
      {...pressAttributes(line.track)}
      id={id}
      type="button"
      role="option"
      aria-selected={lit}
      tabIndex={-1}
      // A press takes the line without taking the focus from the field.
      onMouseDown={(event) => event.preventDefault()}
      onMouseMove={lit ? undefined : onLight}
      onClick={line.take}
      className={cn(
        MENU_ITEM_CLASS,
        "fr:w-full fr:shrink-0 fr:border-0 fr:text-left fr:text-text",
        lit ? "fr:bg-fill-active" : "fr:bg-transparent",
      )}
    >
      <span aria-hidden="true" className="fr:flex fr:shrink-0">
        {line.lead}
      </span>
      <span className="fr:min-w-0 fr:flex-1">
        <span className="fr:block fr:truncate">{line.title}</span>
        {line.detail ? (
          <span className="fr:block fr:truncate fr:text-meta fr:font-regular fr:text-text-muted">
            {line.detail}
          </span>
        ) : null}
      </span>
    </button>
  );
}

/** An address outside Frapp: where it goes, a name for it, and Attach. */
function WebLink({
  host,
  unmet,
  onAttach,
}: {
  host: string;
  unmet: string | null;
  onAttach: (name: string) => void;
}) {
  const [name, setName] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!unmet) onAttach(name);
  };
  return (
    <form onSubmit={submit} className="fr:flex fr:flex-col fr:gap-3">
      <div className="fr:flex fr:items-center fr:gap-2.5 fr:px-2.5 fr:py-1.5">
        <AttachmentLead kind="link" file={null} size="small" />
        <span className="fr:min-w-0 fr:flex-1">
          <span className="fr:block fr:truncate fr:font-medium">{host}</span>
          <span className="fr:block fr:text-meta fr:text-text-muted">
            {EVENT_ATTACHMENT_WORDS.webLink}
          </span>
        </span>
      </div>
      <Field label={EVENT_ATTACHMENT_WORDS.name}>
        <TextField
          size="base"
          value={name}
          placeholder={host}
          maxLength={FRAPP_LINK_TITLE_MAX}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <Button
        type="submit"
        size="small"
        variant="main"
        className="fr:self-end"
        unmet={unmet}
      >
        {FRAPP_LINK_COPY.attach}
      </Button>
    </form>
  );
}
