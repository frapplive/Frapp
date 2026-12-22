"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { randomClientId } from "@repo/api-sdk";
import {
  FRAPP_LINKS_MAX,
  FRAPP_LINK_COPY,
  frappLinkCandidateDetail,
  frappLinkKey,
  frappLinkRow,
  frappLinksHold,
  frappLinkTitle,
  frappLinkUrlProblem,
  frappWebLinkTitle,
  isFrappRecordLink,
  linkHost,
  normalizeFrappLinkUrl,
  parseFrappAppLink,
  readFrappLinks,
  withEventLinkTitles,
  withFrappLink,
  withKeptEventAttachments,
  type FrappLink,
  type FrappLinkResolved,
  type FrappLinkTarget,
  type FrappTitledLink,
} from "@repo/validation";
import { useDocumentsOn, useMeetingsOn } from "./chapter-gates";
import { fileKind, type FileKind } from "./document-library";
import { canTryAgain, failureLine } from "./error-copy";
import type { EventAgenda } from "./event-agenda";
import { EVENT_ATTACHMENT_WORDS } from "./event-attachment-words";
import type { EventPage } from "./event-page";
import { FILE_KIND_WORD } from "./resources-browse";
import { RESOURCE_MENU_LABELS } from "./resource-menu";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import {
  useFrappLinkCandidates,
  useFrappLinks,
  type FrappLinkCandidate,
} from "./use-frapp-links";
import { useNowDate } from "./use-now";

/**
 * An event's attachments (#7974, `spec/behavior/events.md` § Agenda and
 * attachments) as web's and the phone's event page draw them: the rows, what
 * each row's menu holds, a file on its way up, and every change whoever may
 * edit the event makes. Each app draws it, picks a file and sends its bytes.
 */

type Ready = Extract<EventPage, { status: "ready" }>;

/** What a row's "..." offers, in order; Remove is ruled off from the rest. */
export type AttachmentAction =
  "download" | "send-in-chat" | "copy-link" | "details" | "rename" | "remove";

/** Each one's words; the phone says Save or share for Download. */
export const ATTACHMENT_ACTION_LABELS: Record<AttachmentAction, string> = {
  download: RESOURCE_MENU_LABELS.download,
  "send-in-chat": RESOURCE_MENU_LABELS["send-in-chat"],
  "copy-link": RESOURCE_MENU_LABELS["copy-link"],
  details: RESOURCE_MENU_LABELS.details,
  rename: EVENT_ATTACHMENT_WORDS.rename,
  remove: EVENT_ATTACHMENT_WORDS.remove,
};

/** A menu's rows, Remove ruled off when it isn't alone. */
export function attachmentMenu<Entry>(
  actions: readonly AttachmentAction[],
  entry: (action: AttachmentAction, label: string) => Entry,
): (Entry | "separator")[] {
  return actions.flatMap((action, at) => {
    const row = entry(action, ATTACHMENT_ACTION_LABELS[action]);
    return action === "remove" && at > 0 ? ["separator" as const, row] : [row];
  });
}

export interface AttachmentRow {
  key: string;
  link: FrappLink;
  name: string;
  detail: string | null;
  /** What a file is, for its symbol; null for the rest, or unread. */
  file: FileKind | null;
  /** False while its name is on its way, or when it can't be opened. */
  opens: boolean;
  /** Its name isn't this member's to read, or not here yet. */
  muted: boolean;
  /** There, but not this member's to open: a lock. */
  locked: boolean;
  /** A file's folder, for its card in a conversation. */
  folder: string | null;
  actions: AttachmentAction[];
}

/** A file on its way up, or one that didn't make it. */
export interface AttachmentUpload {
  key: string;
  name: string;
  file: FileKind;
  state: "sending" | "failed";
}

/**
 * Sends one file for the event and files it: the document it became, or the
 * file to send again with why it was refused, when the server said.
 */
export type SendAttachment<F> = (
  file: F,
  eventId: string,
) => Promise<{ documentId: string } | { again: F; reason: string | null }>;

export interface AttachmentSay {
  /**
   * What didn't happen, for the error toast (#8544). `track` is its recorded
   * name; `again` does it again, when trying again can fix it.
   */
  failed: (line: string, track: string, again?: () => void) => void;
  /** "Removed Bylaws", with Undo. */
  undo: (line: string, track: string, onUndo: () => void) => void;
}

/** What each kind of row offers, before Remove. */
function actionsFor(link: FrappLink, ok: boolean): AttachmentAction[] {
  if (link.kind === "link") return ["copy-link"];
  if (!ok) return [];
  return link.kind === "document"
    ? ["download", "send-in-chat", "copy-link", "details"]
    : ["copy-link"];
}

export function useEventAttachments<F>(
  page: Ready,
  agenda: Pick<EventAgenda, "lists">,
  {
    hold,
    send,
    say,
  }: {
    /** Why a paid write can't be made right now, or null (`paidWriteHold`). */
    hold: string | null;
    send: SendAttachment<F>;
    say: AttachmentSay;
  },
) {
  const eventId = page.event.id;
  const { lists } = agenda;
  const links = lists.attachments;
  const canEdit = page.canEdit && !hold;
  const now = useNowDate();
  const { resolved, isLoading } = useFrappLinks(links);
  // What this member just attached, named at once from where they picked it.
  const [known, setKnown] = useState<ReadonlyMap<string, FrappLinkResolved>>(
    new Map(),
  );
  const [uploads, setUploads] = useState<
    (AttachmentUpload & { sending: F; contentType: string })[]
  >([]);
  const saveAfterLeaving = useSaveAfterLeaving();
  const documentsOn = useDocumentsOn();
  // Whether the page is still open when an upload finishes or Undo is pressed.
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  const dropped = useRef(new Set<string>());

  const count = links.length + lists.attachmentsHidden + uploads.length;
  const latest = useRef({ lists, say, send, count });
  useEffect(() => {
    latest.current = { lists, say, send, count };
  });

  const kindOf = (contentType: string | null | undefined) =>
    fileKind({ content_type: contentType ?? null });

  const rows = links.map((link): AttachmentRow => {
    const key = isFrappRecordLink(link) ? frappLinkKey(link) : null;
    const answer = key ? (resolved.get(key) ?? known.get(key)) : undefined;
    const file =
      answer?.state === "ok" && link.kind === "document"
        ? kindOf(answer.content_type)
        : null;
    const row = frappLinkRow(
      link,
      answer,
      now,
      file ? FILE_KIND_WORD[file] : null,
    );
    const actions = actionsFor(link, answer?.state === "ok");
    if (canEdit && link.kind === "link") actions.push("rename");
    if (canEdit) actions.push("remove");
    return {
      key: link.id,
      link,
      name: row.name,
      detail: row.detail,
      file,
      // One the answer never came for opens, and its own page decides.
      opens: row.opens && !(row.pending && isLoading),
      muted: row.pending || !row.opens,
      locked: answer?.state === "hidden",
      folder: answer?.folder ?? null,
      actions,
    };
  });

  const cantAttach = (name: string) =>
    latest.current.say.failed(
      EVENT_ATTACHMENT_WORDS.attachFailed(name),
      "event-attachments: attach failed",
    );

  /** Puts one on the event once its page was left. */
  const attachAfterLeaving = async (
    name: string,
    change: (stored: readonly FrappLink[]) => FrappLink[],
  ): Promise<void> => {
    try {
      await saveAfterLeaving(eventId, change);
    } catch (error) {
      latest.current.say.failed(
        failureLine(error, EVENT_ATTACHMENT_WORDS.attachFailed(name)),
        "event-attachments: attach failed",
        canTryAgain(error)
          ? () => void attachAfterLeaving(name, change)
          : undefined,
      );
    }
  };

  const know = (target: FrappLinkTarget, facts: Partial<FrappLinkResolved>) => {
    const key = frappLinkKey(target);
    setKnown((held) =>
      new Map(held).set(key, {
        key,
        state: "ok",
        title: null,
        date: null,
        author: null,
        ...facts,
      }),
    );
  };

  /** Attaches a record the picker offered. */
  const attachRecord = (record: FrappLinkCandidate) => {
    know(record.target, {
      title: record.name,
      date: record.kind === "document" ? null : record.date,
      author: record.author ?? null,
      folder: record.folder ?? null,
      content_type: record.contentType ?? null,
    });
    attach(record.target);
  };

  const attach = (
    target: FrappLinkTarget | { kind: "link"; url: string; title: string },
  ) => {
    lists.changeAttachments((current) =>
      withFrappLink(current, target, randomClientId),
    );
    void lists.flush();
  };

  const run = async (
    key: string,
    file: F,
    name: string,
    contentType: string,
  ) => {
    const sent = await latest.current.send(file, eventId).catch(() => ({
      again: file,
      reason: null,
    }));
    // Removed while it went up: the file stays in Resources, off this event.
    if (dropped.current.has(key)) return;
    const now = latest.current;
    if ("documentId" in sent) {
      const target = {
        kind: "document",
        document_id: sent.documentId,
      } as const;
      if (!open.current) {
        await attachAfterLeaving(name, (stored) =>
          withFrappLink(stored, target, randomClientId),
        );
        return;
      }
      setUploads((all) => all.filter((one) => one.key !== key));
      // Another editor filled the list while it went up.
      if (
        now.lists.attachments.length + now.lists.attachmentsHidden >=
        FRAPP_LINKS_MAX
      ) {
        cantAttach(name);
        return;
      }
      know(target, { title: name, content_type: contentType });
      now.lists.changeAttachments((current) =>
        withFrappLink(current, target, randomClientId),
      );
      void now.lists.flush();
      return;
    }
    setUploads((all) =>
      all.map((one) =>
        one.key === key
          ? { ...one, state: "failed", sending: sent.again }
          : one,
      ),
    );
    // The row says it didn't upload; the server's own reason, or a page left
    // before the answer, says it here.
    if (sent.reason) now.say.failed(sent.reason, "event-attachments: refused");
    else if (!open.current) {
      now.say.failed(
        `${name}: ${EVENT_ATTACHMENT_WORDS.uploadFailed}`,
        "event-attachments: upload failed",
      );
    }
  };

  /** Sends a picked file up; its row is there at once. */
  const upload = (sending: F, name: string, contentType: string) => {
    const key = randomClientId();
    setUploads((all) => [
      ...all,
      {
        key,
        name,
        file: kindOf(contentType),
        sending,
        contentType,
        state: "sending",
      },
    ]);
    void run(key, sending, name, contentType);
  };

  const uploadMenu = {
    retry: (key: string) => {
      const one = uploads.find((each) => each.key === key);
      if (!one || one.state === "sending") return;
      setUploads((all) =>
        all.map((each) =>
          each.key === key ? { ...each, state: "sending" } : each,
        ),
      );
      void run(key, one.sending, one.name, one.contentType);
    },
    remove: (key: string) => {
      dropped.current.add(key);
      setUploads((all) => all.filter((one) => one.key !== key));
    },
  };

  const remove = (row: AttachmentRow) => {
    const at = links.findIndex((link) => link.id === row.key);
    if (at === -1) return;
    lists.changeAttachments((current) =>
      current.filter((link) => link.id !== row.key),
    );
    void lists.flush();
    say.undo(
      row.muted && row.link.kind !== "link"
        ? EVENT_ATTACHMENT_WORDS.removedUnnamed
        : EVENT_ATTACHMENT_WORDS.removed(row.name),
      "event-attachments: removed",
      () => {
        const putBack = (current: readonly FrappLink[]) =>
          current.some((link) => link.id === row.key)
            ? [...current]
            : [...current.slice(0, at), row.link, ...current.slice(at)];
        if (!open.current) {
          void attachAfterLeaving(row.name, putBack);
          return;
        }
        const back = latest.current;
        // What was attached since took its place.
        if (back.count >= FRAPP_LINKS_MAX) {
          cantAttach(row.name);
          return;
        }
        back.lists.changeAttachments(putBack);
        void back.lists.flush();
      },
    );
  };

  const rename = (row: AttachmentRow, title: string) => {
    lists.changeAttachments((current) =>
      current.map((link) =>
        link.id === row.key && link.kind === "link"
          ? { ...link, title: frappWebLinkTitle(title, link.url) }
          : link,
      ),
    );
    void lists.flush();
  };

  return {
    canEdit,
    /** An editor always has the section; a reader once something is in it. */
    shown: canEdit || rows.length > 0,
    count,
    full: count >= FRAPP_LINKS_MAX,
    /** Files are kept in Documents, so a chapter without it takes none. */
    takesFiles: documentsOn,
    rows,
    uploads: uploads as AttachmentUpload[],
    links,
    attachRecord,
    /** Attaches a web address under a name, its host when none is given. */
    attachWeb: (url: string, title: string) =>
      attach({ kind: "link", url, title: frappWebLinkTitle(title, url) }),
    upload,
    retryUpload: uploadMenu.retry,
    removeUpload: uploadMenu.remove,
    remove,
    rename,
  };
}

export type EventAttachments<F> = ReturnType<typeof useEventAttachments<F>>;

/** One save at a time: each writes the whole list it has just read. */
let savesAfterLeaving: Promise<unknown> = Promise.resolve();

/**
 * Changes an event's attachments once its page was left (an upload that
 * finished, or Undo): the page's editor went with it, so the event is read
 * fresh and saved from that, rather than from a list that may be minutes old.
 */
function useSaveAfterLeaving() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  const save = async (
    eventId: string,
    change: (stored: readonly FrappLink[]) => FrappLink[],
  ) => {
    const path = { params: { path: { id: eventId } } };
    const { data, error } = await client.GET("/v1/events/{id}", path);
    if (error) throw error;
    const stored = data.attachments;
    const before = readFrappLinks(stored);
    const after = change(before);
    if (after.length === before.length) {
      if (before.length >= FRAPP_LINKS_MAX) throw new Error("full");
      return;
    }
    const { error: refused } = await client.PATCH("/v1/events/{id}", {
      ...path,
      body: {
        attachments: withKeptEventAttachments(
          withEventLinkTitles(after),
          stored,
        ) as FrappTitledLink[],
        attachments_all_kinds: true,
      },
    });
    if (refused) throw refused;
    await queryClient.invalidateQueries({ queryKey: ["events", chapterId] });
  };
  return (...args: Parameters<typeof save>) => {
    const saved = savesAfterLeaving.then(() => save(...args));
    savesAfterLeaving = saved.catch(() => undefined);
    return saved;
  };
}

/** What the Attach picker shows for what is typed. */
export type AttachPicker =
  | {
      kind: "list";
      /** "Recent" before anything is typed. */
      heading: string | null;
      options: { record: FrappLinkCandidate; detail: string }[];
      loading: boolean;
      /** Said under the options when there are none, or a read failed. */
      line: string | null;
    }
  | {
      kind: "web";
      url: string;
      host: string;
      /** Attach's hover word while it can't be pressed, or null. */
      unmet: string | null;
    }
  /** An address that can't be attached, and why. */
  | { kind: "problem"; line: string };

/** An address as pasted: anything else typed is a search. */
const ADDRESS = /^https?:\/\//i;

/**
 * The picker's one field, read as it is typed in: a search over files,
 * minutes and events, or a pasted address. An address in Frapp finds the
 * record it names; any other asks for a name.
 */
export function useAttachPicker(
  typed: string,
  {
    open,
    eventId,
    links,
    origins,
  }: {
    open: boolean;
    eventId: string;
    links: readonly FrappLink[];
    /** The app's own web addresses, where a pasted record's address is. */
    origins: readonly string[];
  },
): AttachPicker {
  const now = useNowDate();
  const text = typed.trim();
  const address = ADDRESS.test(text);
  const target = address ? parseFrappAppLink(text, origins) : null;
  const pasted = useMemo<FrappLink[]>(
    () => (target ? [{ ...target, id: "pasted" }] : []),
    // The target is built from the text alone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [text],
  );
  const { resolved, isLoading } = useFrappLinks(open ? pasted : NONE);
  const documentsOn = useDocumentsOn();
  const minutesOn = useMeetingsOn();
  const found = useFrappLinkCandidates(address ? "" : text, {
    enabled: open,
    documents: documentsOn,
    minutes: minutesOn,
    leaveOut: (one) =>
      frappLinksHold(links, one) ||
      (one.kind === "event" && one.event_id === eventId),
    now,
  });

  if (target?.kind === "event" && target.event_id === eventId) {
    // Its own page is never attached to it, as the search never offers it.
    return { kind: "problem", line: FRAPP_LINK_COPY.noMatches };
  }
  if (target) {
    const answer = resolved.get(frappLinkKey(target));
    if (!answer) {
      return {
        kind: "list",
        heading: null,
        options: [],
        loading: isLoading,
        line: isLoading ? null : FRAPP_LINK_COPY.loadFailed,
      };
    }
    if (answer.state !== "ok") {
      return {
        kind: "problem",
        line:
          answer.state === "hidden"
            ? FRAPP_LINK_COPY.hidden
            : FRAPP_LINK_COPY.noMatches,
      };
    }
    if (frappLinksHold(links, target)) {
      return { kind: "problem", line: EVENT_ATTACHMENT_WORDS.held };
    }
    const record: FrappLinkCandidate = {
      target,
      name: answer.title ?? FRAPP_LINK_COPY.kindNames[target.kind],
      kind: target.kind,
      date: answer.date,
      folder: answer.folder,
      contentType: answer.content_type,
      author: answer.author,
    };
    return {
      kind: "list",
      heading: null,
      options: [{ record, detail: frappLinkCandidateDetail(record, now) }],
      loading: false,
      line: null,
    };
  }
  if (address) {
    const problem = frappLinkUrlProblem(text);
    const url = normalizeFrappLinkUrl(text);
    if (problem || !url) {
      return { kind: "problem", line: problem ?? FRAPP_LINK_COPY.noMatches };
    }
    return {
      kind: "web",
      url,
      host: frappLinkTitle(linkHost(url)),
      unmet: frappLinksHold(links, { kind: "link", url })
        ? EVENT_ATTACHMENT_WORDS.held
        : null,
    };
  }
  return {
    kind: "list",
    heading:
      !text && found.candidates.length > 0
        ? EVENT_ATTACHMENT_WORDS.recent
        : null,
    options: found.candidates.map((record) => ({
      record,
      detail: frappLinkCandidateDetail(record, now),
    })),
    loading: found.isLoading && found.candidates.length === 0,
    line: found.isError
      ? FRAPP_LINK_COPY.loadFailed
      : text && !found.isLoading && found.candidates.length === 0
        ? FRAPP_LINK_COPY.noMatches
        : null,
  };
}

const NONE: readonly FrappLink[] = [];
