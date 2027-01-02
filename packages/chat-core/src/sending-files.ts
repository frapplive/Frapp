import { randomClientId } from "@repo/api-sdk";
import type { OutboxAttachment, OutboxRow } from "./adapters";
import {
  type ChatActionContext,
  discardOutboxRow,
  failHeldMessage,
  holdMessage,
  resumeHeldMessage,
  retryOutboxRow,
  sendArgsFromOutbox,
  sendMessage,
  type SendMessageArgs,
  type SendMessageResult,
} from "./chat-client";
import type {
  NewStagedUpload,
  StagedUpload,
  StagedUploads,
} from "./staged-uploads";

/**
 * Messages sent while their files were still going up (#9543), for both apps.
 *
 * Send takes the box's files along with the message, uploads and all. The
 * message shows to its sender at once and is posted once every file is in, so
 * nobody else sees it without one. A file that fails makes the message read as
 * not sent, and its Retry sends up only what failed.
 *
 * It runs outside React, as the uploads do, so leaving the conversation stops
 * nothing. Each message's files wait in the upload store under the message's
 * own name, and its words in the outbox: on the phone with what the files need
 * to go up again after a restart (`resume`).
 */

const SENT = "sent:";

/** Where a sent message's files wait in the upload store. */
const scopeOf = (clientId: string): string => `${SENT}${clientId}`;

/** Whether what waits there is a sent message's, and not a message box's. */
export const isSentScope = (scope: string): boolean => scope.startsWith(SENT);

/**
 * The sender's own copy of a file the server now has, told by its name and
 * size: their device draws it at once.
 */
export function ownCopyOf<Own extends Pick<StagedUpload, "attachment">>(
  files: readonly Own[],
  sent: { filename: string; byte_size: number | null },
): Own | undefined {
  return files.find(
    ({ attachment }) =>
      attachment?.filename === sent.filename &&
      (attachment.byteSize ?? null) === sent.byte_size,
  );
}

/** How many messages' pictures are kept to draw once they are sent. */
const MAX_DRAWN = 200;

/** A message that isn't sent because one of its files didn't go up. */
export type FilesFailedNotice = {
  channelId: string;
  clientId: string;
  /** Sends up what failed; `null` when it would be refused again. */
  retry: (() => void) | null;
};

/**
 * Hears a message fail. What it answers is run once that is no longer so: the
 * message is tried again, or is gone.
 */
type HearsFailed = (notice: FilesFailedNotice) => (() => void) | void;

/** A message waiting for its files, as this app runs it. */
type Waiting = {
  ctx: ChatActionContext;
  row: OutboxRow;
  /** The files the outbox knows are in, by their place. */
  saved: Set<number>;
  /** Its files failed: `final` when one would be refused again. */
  failed: "again" | "final" | null;
};

export type FilesOnTheirWay<Own> = ReturnType<typeof filesOnTheirWay<Own>>;

export function filesOnTheirWay<Own>(
  uploads: StagedUploads<Own>,
  {
    keep,
    release,
  }: {
    /**
     * What `resume` needs to draw a file and send it up again. Left out where
     * a picked file goes with the page.
     */
    keep?: (file: StagedUpload & Own) => Record<string, unknown>;
    /** Lets go of what the app holds to draw a file, as the store's does. */
    release?: (file: StagedUpload & Own) => void;
  } = {},
) {
  type File = StagedUpload & Own;
  const NONE: readonly File[] = [];
  const waiting = new Map<string, Waiting>();
  /** The files of messages that have gone, to draw until the server's are read. */
  const drawn = new Map<string, readonly File[]>();
  const onFailed = new Set<HearsFailed>();
  /** What takes back what was said of a message that failed. */
  const said = new Map<string, (() => void)[]>();

  const filesOf = (clientId: string): readonly File[] =>
    uploads.rowsIn(scopeOf(clientId));
  const claims = (files: readonly File[]): OutboxAttachment[] =>
    files.flatMap(({ attachment }) => attachment ?? []);

  const forget = (clientId: string): void => {
    for (const file of drawn.get(clientId) ?? []) release?.(file);
    drawn.delete(clientId);
  };
  const takeBack = (clientId: string): void => {
    const over = said.get(clientId) ?? [];
    said.delete(clientId);
    for (const end of over) end();
  };
  /** The message has gone: its files wait no more, and are still drawn. */
  const settle = (clientId: string): void => {
    const files = filesOf(clientId);
    if (files.length === 0) return;
    drawn.set(clientId, files);
    uploads.take(scopeOf(clientId));
    for (const oldest of drawn.keys()) {
      if (drawn.size <= MAX_DRAWN) break;
      forget(oldest);
    }
  };

  /** Posts a message whose files are all in. */
  const post = async (
    ctx: ChatActionContext,
    clientId: string,
    args: SendMessageArgs,
  ): Promise<SendMessageResult> => {
    const attachments = claims(filesOf(clientId));
    const result = await sendMessage(ctx, {
      ...args,
      clientMessageId: clientId,
      attachments: attachments.length > 0 ? attachments : null,
    });
    settle(clientId);
    return result;
  };

  const fail = (message: Waiting, failed: readonly File[]): void => {
    const { ctx, row } = message;
    const refused = failed.find(({ retryable }) => !retryable);
    message.failed = refused ? "final" : "again";
    void failHeldMessage(ctx, row, {
      reason: (refused ?? failed[0])?.reason ?? "",
      final: !!refused,
      files: row.files?.length ?? 0,
      failed: failed.length,
    });
    takeBack(row.clientId);
    const notice: FilesFailedNotice = {
      channelId: row.channelId,
      clientId: row.clientId,
      retry: refused ? null : () => void retry(ctx, row),
    };
    said.set(
      row.clientId,
      [...onFailed].flatMap((hear) => hear(notice) ?? []),
    );
  };

  /** Moves a message on by what its files have come to. */
  const check = (clientId: string): void => {
    const message = waiting.get(clientId);
    if (!message) return;
    const { ctx, row, saved } = message;
    const files = filesOf(clientId);
    // Every one of them, or it would go without the one that is missing.
    if (files.length !== row.files?.length) return;
    if (claims(files).length === files.length) {
      waiting.delete(clientId);
      void post(ctx, clientId, sendArgsFromOutbox(row)).catch(() => undefined);
      return;
    }
    files.forEach(({ attachment }, index) => {
      if (!attachment || saved.has(index)) return;
      saved.add(index);
      void ctx.outbox.fileIn(clientId, index, attachment);
    });
    const failed = files.filter(({ status }) => status === "failed");
    const refused = failed.some(({ retryable }) => !retryable);
    if (refused ? message.failed !== "final" : failed[0] && !message.failed) {
      fail(message, failed);
    }
  };
  const watch = (ctx: ChatActionContext, row: OutboxRow): void => {
    const saved = new Set<number>();
    row.files?.forEach(({ attachment }, index) => {
      if (attachment) saved.add(index);
    });
    const failed =
      row.status !== "failed" ? null : row.final ? "final" : "again";
    waiting.set(row.clientId, { ctx, row, saved, failed });
  };

  /** Lets every message's files go. Its words wait in its member's outbox. */
  const letAllGo = (): void => {
    const left = [...waiting];
    waiting.clear();
    for (const [clientId, { ctx }] of left) {
      uploads.drop(uploads.take(scopeOf(clientId)));
      void ctx.outbox.letFilesGo(clientId);
    }
    for (const clientId of [...said.keys()]) takeBack(clientId);
    for (const clientId of [...drawn.keys()]) forget(clientId);
  };

  uploads.subscribe((scope) => {
    if (scope === null) letAllGo();
    else if (isSentScope(scope)) check(scope.slice(SENT.length));
  });

  /**
   * Sends what failed up again. A message whose files are all up is the
   * outbox's to retry, and one with a file that would be refused again has no
   * other try.
   */
  async function retry(ctx: ChatActionContext, row: OutboxRow): Promise<void> {
    if (!row.files) return retryOutboxRow(ctx, row);
    const files = filesOf(row.clientId);
    if (row.final || files.length !== row.files.length) return;
    takeBack(row.clientId);
    const requeued = resumeHeldMessage(ctx, row);
    for (const { key, status } of files) {
      if (status === "failed") uploads.retry(key);
    }
    // Once they all go again: one still waiting for its turn reads as failed.
    watch(ctx, { ...row, status: "waiting", final: undefined });
    await requeued;
    check(row.clientId);
  }

  return {
    /**
     * Sends a message with everything that waits in `box`, up or not. Throws
     * as `sendMessage` does when it can be neither sent nor kept; its files
     * are then the message's until `giveBack` or `letGo`.
     */
    send: async (
      ctx: ChatActionContext,
      box: string | null,
      args: SendMessageArgs,
    ): Promise<SendMessageResult> => {
      // Nothing goes, and it says so: the box keeps its files.
      if (!ctx.userId) return sendMessage(ctx, args);
      const clientId = args.clientMessageId ?? randomClientId();
      if (box) uploads.move(box, scopeOf(clientId));
      const files = filesOf(clientId);
      if (claims(files).length === files.length) {
        return post(ctx, clientId, args);
      }
      const row = await holdMessage(
        ctx,
        { ...args, clientMessageId: clientId },
        files.map((file) => ({
          attachment: file.attachment,
          local: keep?.(file) ?? null,
        })),
      );
      if (row) watch(ctx, row);
      // One may have come in, or failed, while the message was being saved.
      check(clientId);
      return {};
    },

    /** Gives a message's files back to the box it couldn't be sent from. */
    giveBack: (clientId: string, box: string): void =>
      uploads.move(scopeOf(clientId), box),
    /** Lets go of a message's files where its box has moved on. */
    letGo: (clientId: string): void =>
      uploads.drop(uploads.take(scopeOf(clientId))),

    letAllGo,

    retry,

    /**
     * Drops a message that isn't sent, and stops what is still going up. One
     * that went while the member was deciding is the server's, and stays.
     */
    discard: async (ctx: ChatActionContext, row: OutboxRow): Promise<void> => {
      const { clientId } = row;
      if (row.status === "waiting" && !waiting.has(clientId)) return;
      waiting.delete(clientId);
      takeBack(clientId);
      uploads.drop(uploads.take(scopeOf(clientId)));
      forget(clientId);
      await discardOutboxRow(ctx, row);
    },

    /**
     * Takes up the messages a restart left waiting in this chapter, and draws
     * the ones that had failed. `bringBack` makes each one's files again from
     * what `keep` kept. Safe to ask for again: one already here is left alone.
     */
    resume: async (
      ctx: ChatActionContext,
      bringBack: (row: OutboxRow) => Promise<NewStagedUpload<Own>[]>,
      /** Aborted once the member or the chapter isn't the one it is for. */
      signal: AbortSignal,
    ): Promise<void> => {
      for (const row of await ctx.outbox.listWithFiles()) {
        if (row.chapterId !== ctx.chapterId) continue;
        const files = await bringBack(row);
        if (signal.aborted) return;
        if (waiting.has(row.clientId) || filesOf(row.clientId).length > 0) {
          continue;
        }
        watch(ctx, row);
        uploads.stage(
          scopeOf(row.clientId),
          files,
          uploads.era(),
          row.channelId,
        );
        check(row.clientId);
      }
    },

    /**
     * A message's files as its sender's device has them: while they go up,
     * and after, so the message never waits to draw what was just sent.
     */
    filesOf: (clientId: string | null | undefined): readonly File[] => {
      if (!clientId) return NONE;
      const going = filesOf(clientId);
      return going.length > 0 ? going : (drawn.get(clientId) ?? NONE);
    },

    /** Hears each message that isn't sent because of its files. */
    onFailed: (hear: HearsFailed): (() => void) => {
      onFailed.add(hear);
      return () => void onFailed.delete(hear);
    },
  };
}
