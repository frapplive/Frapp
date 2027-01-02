import type { NetworkState } from "@repo/chat-core/adapters";
import { onceOnline, whenOnline } from "@repo/chat-core/when-online";
import { canRetryUpload } from "@repo/hooks/error-copy";
import {
  chatGatheredLinks,
  type GatheredUploadLinks,
  LINK_PACE,
  type RequestChatUploadUrls,
} from "@repo/hooks/pick-upload-links";
import { requestPace } from "@repo/hooks/request-pace";
import type { ChatUploadFileBody } from "@repo/hooks/use-chat";
import { againOnReturn } from "@/lib/return-from-background";

/**
 * One conversation's uploader (#9544): where its photos and videos ask for
 * their upload links, and the line its photos are made ready in.
 *
 * The link route allows ten requests a minute, and the library stages a photo
 * at each tap, so a photo can't ask alone and a pick has no count to wait
 * for. Everything a conversation sends asks here, whichever way it came (the
 * library where the keyboard is, the full-screen picker, the camera, a
 * message brought back after a restart) and on every try, and the asks go in
 * few requests (`gatherUploadLinks`). Every conversation's requests keep to
 * one pace (`requestPace`), so many small picks in a row wait a moment
 * instead of running into the limit. A thread's replies ask apart from its
 * channel's messages, because the request says which it is for.
 *
 * With no signal a request waits for it, and takes what was picked meanwhile.
 * One cut off by leaving the app or losing the connection goes again, as the
 * uploads do.
 *
 * Held outside React, as the photos are (`staged-photos.ts`): leaving the
 * conversation stops nothing.
 */
export type ChatUploader = {
  /** One file's link, asked for with whatever else asks about now. */
  mint: GatheredUploadLinks<ChatUploadFileBody, unknown>["mint"];
  /**
   * Runs `work` once everything given before it has ended: photos are made
   * ready one at a time, so a pick of ten holds one full-size photo in
   * memory.
   */
  inTurn: <T>(work: () => Promise<T>) => Promise<T>;
};

type Held = ChatUploader & {
  /** Whoever asked last: the request goes out under their sign-in. */
  requestUrls: RequestChatUploadUrls;
  net: NetworkState;
};

const uploaders = new Map<string, Held>();
let pace = requestPace(LINK_PACE);

/** What a request waits for before it goes: a signal, then its turn. */
function holdFor(net: NetworkState): Promise<void> | null {
  if (net.isOffline()) return whenOnline(net);
  const wait = pace.waitMs();
  if (wait > 0) return new Promise((go) => setTimeout(go, Math.ceil(wait)));
  pace.count();
  return null;
}

export function chatUploader(
  channelId: string,
  forThread: boolean,
  requestUrls: RequestChatUploadUrls,
  net: NetworkState,
): ChatUploader {
  const key = `${channelId}|${forThread ? "thread" : "channel"}`;
  const held = uploaders.get(key);
  if (held) {
    held.requestUrls = requestUrls;
    held.net = net;
    return held;
  }
  let before: Promise<unknown> = Promise.resolve();
  const links = chatGatheredLinks(
    channelId,
    forThread,
    (request) => {
      const retries = { worthAnother: canRetryUpload, signal: request.signal };
      return onceOnline(
        made.net,
        () => againOnReturn(() => made.requestUrls(request), retries),
        retries,
      );
    },
    () => holdFor(made.net),
  );
  const made: Held = {
    requestUrls,
    net,
    mint: links.mint,
    inTurn: (work) => {
      const turn = before.then(work);
      before = turn.catch(() => undefined);
      return turn;
    },
  };
  uploaders.set(key, made);
  return made;
}

/** Test seam: no conversation has an uploader, and nothing has been asked. */
export function resetChatUploadersForTests(): void {
  uploaders.clear();
  pace = requestPace(LINK_PACE);
}
