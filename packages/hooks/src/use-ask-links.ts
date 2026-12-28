import { useMemo, useRef, useState } from "react";
import { randomClientId } from "@repo/api-sdk";
import {
  ASK_LINK_WORDS,
  askLinkMark,
  askLinkName,
  askLinkSite,
  askSourceChip,
  askSourceTarget,
  can,
  FRAPP_LINK_COPY,
  FRAPP_LINKS_MAX,
  frappLinkKey,
  frappLinkRow,
  frappLinksHold,
  frappWebLinkOpens,
  frappWebLinkTitle,
  isFrappRecordLink,
  normalizeFrappLinkUrl,
  parseFrappAppLink,
  TOAST_UNDO_WORD,
  withFrappLink,
  type AskAnswer,
  type AskLink,
  type AskLinkMark,
  type AskSource,
  type FrappLink,
} from "@repo/validation";
import { errorCopy, MemberFacingError } from "./error-copy";
import { linkFilingAsk } from "./link-filing";
import { readTaskRows } from "./task-page";
import { useLinkPreviewImage } from "./use-chat";
import { useFrappLinks } from "./use-frapp-links";
import { useLinkFiling } from "./use-google-drive-links";
import { useTask, useUpdateTask } from "./use-tasks";
import { useMyPermissions } from "./use-user";

/**
 * The links in a Frapp Intelligence answer (#8555, `spec/behavior/ai.md`
 * § Links in an answer), worked out once for web's card and the phone's: what
 * each reads as, who posted it and where, and what the member can do with it.
 * Nothing here acts without a press, and the server checks each again.
 */

/** One link as the card draws it. */
export type AskLinkRow = {
  link: AskLink;
  source: AskSource | undefined;
  name: string;
  /** Where it goes, by its address; null when the name already says it. */
  site: string | null;
  mark: AskLinkMark;
  /** "Jordan Lee in #general", or the document it was written in. */
  from: string | null;
  /** The message it was posted in, which its picture is read from. */
  message: { channelId: string; messageId: string } | null;
};

/**
 * What leads a link's card: its preview picture, from the message it was
 * posted in and never from the site. `null` while that is on its way,
 * `undefined` where it has none, and its mark stands instead.
 */
export function useAskLinkPicture({
  link,
  message,
}: Pick<AskLinkRow, "link" | "message">): string | null | undefined {
  const shown = link.has_image && message !== null;
  const { data, isPending } = useLinkPreviewImage(
    message?.channelId ?? "",
    message?.messageId ?? "",
    link.url,
    shown,
  );
  if (!shown) return undefined;
  return isPending ? null : (data ?? undefined);
}

const NO_LINKS: readonly AskLink[] = [];

/**
 * The answer's links under the names they read by, in the sentence and on the
 * card: a link to something in Frapp takes that thing's own name, when this
 * member can open it. `origins` are this build's own addresses.
 */
export function useAskLinks(
  answer: Pick<AskAnswer, "links"> | null,
  origins: readonly string[] = [],
): readonly AskLink[] {
  const links = answer?.links ?? NO_LINKS;
  // By value: an answer read again is a new object with the same links.
  const key = JSON.stringify([links, origins]);
  const records = useMemo(() => {
    const [held, own] = JSON.parse(key) as [AskLink[], string[]];
    return held.map((link): FrappLink | null => {
      const target = parseFrappAppLink(link.url, own);
      return target && ({ ...target, id: link.url } as FrappLink);
    });
  }, [key]);
  const asked = useMemo(
    () => records.filter((record) => record !== null),
    [records],
  );
  const { resolved } = useFrappLinks(asked);
  return useMemo(() => {
    const [held] = JSON.parse(key) as [AskLink[]];
    return held.map((link, index) => {
      const record = records[index];
      if (!record || !isFrappRecordLink(record)) return link;
      const found = resolved.get(frappLinkKey(record));
      return found?.state === "ok"
        ? { ...link, title: frappLinkRow(record, found).name }
        : link;
    });
  }, [key, records, resolved]);
}

/** The card's rows, one a link. */
export function askLinkRows(
  links: readonly AskLink[],
  sources: readonly AskSource[],
): AskLinkRow[] {
  return links.map((link) => {
    const source = sources[link.source];
    const target = source ? askSourceTarget(source) : null;
    return {
      link,
      source,
      name: askLinkName(link),
      site: askLinkSite(link),
      mark: askLinkMark(link.url),
      from: source ? askSourceChip(source).name : null,
      message:
        target?.type === "message"
          ? { channelId: target.channel_id, messageId: target.message_id }
          : null,
    };
  });
}

/**
 * The lines under a link's name. On a card of its own, where it goes and then
 * who posted it; among others, both on one line.
 */
export function askLinkLines(
  { site, from }: Pick<AskLinkRow, "site" | "from">,
  alone: boolean,
): { meta?: string; detail?: string } {
  const [first, ...rest] = [site, from].filter((line) => line !== null);
  return alone
    ? { meta: first, detail: rest[0] }
    : { meta: [first, ...rest].join(" · ") || undefined };
}

/** Both apps' `toast`, as far as this needs it. */
type Say = (message: {
  line: string;
  track?: string;
  action?: { label: string; track?: string; onAction: () => void };
}) => void;

/**
 * Attach to task: the asker's open task the answer cites, read as it stands
 * now. Read once for the card, however many links it has, and only for a
 * member who can edit tasks. Never attached by itself (Paul, 2026-12-21).
 */
export function useAskLinkTask(answer: Pick<AskAnswer, "links" | "link_task">) {
  const cited = answer.links?.length ? answer.link_task : null;
  const permissions = useMyPermissions({ enabled: !!cited }).data
    ?.permissions as readonly string[] | undefined;
  const id = cited && can("tasks:manage", permissions) ? cited.id : "";
  const read = useTask(id);
  const update = useUpdateTask();
  // One read, the task as the shared model has it (`readTaskRows`).
  const row = useMemo(
    () => (id && read.data ? readTaskRows([read.data])[0] : undefined),
    [id, read.data],
  );

  /**
   * The task's list is sent whole, so it is read again before each change,
   * and as stored: a kind this build can't draw is sent back as it came. One
   * change at a time, or two would each send the list without the other's.
   */
  const last = useRef<Promise<void>>(Promise.resolve());
  const [changes, setChanges] = useState(0);
  const change = (edit: (links: FrappLink[]) => FrappLink[]) => {
    setChanges((count) => count + 1);
    last.current = last.current
      .catch(() => undefined)
      .then(async () => {
        const { data } = await read.refetch({ throwOnError: true });
        const now = (data as { attachments?: FrappLink[] } | undefined)
          ?.attachments;
        await update.mutateAsync({
          id,
          body: { attachments: edit(now ?? []) },
        });
      })
      .finally(() => setChanges((count) => count - 1));
    return last.current;
  };

  return {
    /** The task, once it is known to be one a link could go on. */
    task: row ? { id, title: row.title } : null,
    /** It is still being read, so what it offers isn't known yet. */
    asking: read.isLoading,
    pending: changes > 0,
    /** What the task offers for one link. */
    stateOf: (address: string): "attached" | "open" | null => {
      const url = normalizeFrappLinkUrl(address);
      if (!row || !url) return null;
      const held = row.attachments;
      if (frappLinksHold(held, { kind: "link", url })) return "attached";
      return !row.isDone &&
        held.length < FRAPP_LINKS_MAX &&
        frappWebLinkOpens(url)
        ? "open"
        : null;
    },
    /** Puts a link on the task. Resolves to what takes it off again. */
    attach: async (link: Pick<AskLink, "url" | "title">) => {
      const url = normalizeFrappLinkUrl(link.url)!;
      const entry = {
        kind: "link" as const,
        url,
        title: frappWebLinkTitle(askLinkName(link), url),
      };
      await change((links) => {
        const next = withFrappLink(links, entry, randomClientId);
        if (!frappLinksHold(next, entry)) {
          throw new MemberFacingError(FRAPP_LINK_COPY.full);
        }
        return next;
      });
      return () =>
        change((links) =>
          links.filter((one) => !(one.kind === "link" && one.url === url)),
        );
    },
  };
}

/** What a link's menu can hold, in the order both apps list it. */
export type AskLinkAction =
  "add" | "in-documents" | "attach" | "on-task" | "send" | "message" | "copy";

/**
 * One link's own state and actions: whether it is in Documents or could be,
 * whether it is on the task or could be, and the last refusal, which stays
 * under its row until the next press.
 */
export function useAskLinkActions(
  row: AskLinkRow,
  task: ReturnType<typeof useAskLinkTask>,
  say: Say,
) {
  const ask = linkFilingAsk(row.link, row.source);
  const { filing, asking, failed, askAgain, setDocument } = useLinkFiling(ask);
  // Who most likely can: a folder can let others add too, which the read says.
  const uploads = can(
    "chapter_docs:upload",
    useMyPermissions({ enabled: !!ask }).data?.permissions as
      readonly string[] | undefined,
  );
  const [failure, setFailure] = useState<string | null>(null);
  const refused = (error: unknown) =>
    setFailure(errorCopy(error, undefined, { serverWritesForMembers: true }));
  const onTask = task.stateOf(row.link.url);
  const document = filing?.document ?? null;
  const documents = document
    ? ("in-documents" as const)
    : (filing && filing.places.length > 0) || (failed && uploads)
      ? ("add" as const)
      : null;

  return {
    /** The Documents and task actions this link offers now, in order. */
    actions: [
      documents,
      onTask && (onTask === "attached" ? "on-task" : "attach"),
      "send",
      row.message && "message",
      "copy",
    ].filter((action) => action !== null) as AskLinkAction[],
    /**
     * What a read still out will most likely add to them, so a card can hold
     * its place and nothing moves under a finger when it comes.
     */
    awaited: {
      documents: asking && uploads,
      task: task.asking,
    },
    /** Null until it is read; `askAgain` when that failed. */
    filing: filing ?? null,
    askAgain: () => void askAgain().catch(() => undefined),
    document,
    task: task.task,
    /** The task is being changed, by this link or another. */
    attaching: task.pending,
    failure,
    clearFailure: () => setFailure(null),
    /** The picker added it. */
    added: (added: { id: string; title: string }, line: string) => {
      setFailure(null);
      setDocument(added);
      say({ line, track: "ask-link: added to documents" });
    },
    /** The picker couldn't. */
    failed: setFailure,
    attach: () => {
      const { task: on } = task;
      if (!on || task.pending) return;
      setFailure(null);
      let undone = false;
      task.attach(row.link).then(
        (undo) =>
          say({
            line: ASK_LINK_WORDS.attachedTo(on.title),
            track: "ask-link: attached to task",
            action: {
              label: TOAST_UNDO_WORD,
              track: "ask-link: undo attach",
              onAction: () => {
                if (undone) return;
                undone = true;
                undo().catch(refused);
              },
            },
          }),
        refused,
      );
    },
  };
}
