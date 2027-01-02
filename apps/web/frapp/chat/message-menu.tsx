import { blockActionLabel } from "@repo/chat-core/block-copy";
import type { ClosableCardKind } from "@repo/chat-core/chat-client";
import { flagChoices, flagPicked } from "@repo/chat-core/message-extras";
import { photoToCopy, type ViewerImage } from "@repo/chat-core/attachments";
import type { MessageActions } from "@repo/chat-core/message-actions";
import {
  MESSAGE_MENU_ROW_LABELS,
  isDangerRow,
  messageMenuRows,
  savePhotosLabel,
  SENDING_MENU_ROWS,
  type MessageMenuRowId,
} from "@repo/chat-core/message-menu";
import {
  captureDateToDate,
  jpegExif,
  MESSAGE_MENU_WORDS,
  type ChatMessageFlag,
} from "@repo/validation";
import { timing } from "@repo/theme/tokens";
import { desktopBridge, type DesktopBridge } from "@/lib/desktop/bridge";
import { canCopyImages, copyImage } from "../ui/copy-image";
import { moreEntry, type MenuEntry } from "@repo/ui/web/menu";
import { remindEntry } from "./remind-entry";

/** What the menu on one message may offer, and what each row does. */
export type MessageMenuInput = {
  /** The viewer sent it. */
  own: boolean;
  actions: MessageActions;
  /** The words Copy text copies, or `null` where there are none. */
  copyText: string | null;
  /**
   * The photos Download saves (#7567): the message's, where it is still there
   * and its row has read them. Empty or absent: no Download row.
   */
  photos?: readonly ViewerImage[];
  /**
   * The file the menu was opened on, by a right click or a press and hold,
   * for Copy Image (#8634): a photo, a video or a document. `null` or absent
   * where it was opened elsewhere.
   */
  pressedFileId?: string | null;
  /**
   * When the message was sent (ISO): the date the desktop app gives a
   * downloaded photo that records none of its own (#7567).
   */
  sentAt?: string;
  /** The conversation is between chapters (`messageMenuRows`). */
  between?: boolean;
  /** Pin or unpin: `channels:manage` (`canChangeMessagePin`). */
  canPin: boolean;
  pinned: boolean;
  /** Someone else's message the unread count would count. */
  canMarkUnread: boolean;
  /** A message in a channel's own list, which a link can open. */
  canCopyLink: boolean;
  /** Opens or starts its thread (`opensThread`, where threads are offered). */
  canThread: boolean;
  /** A sent message that is still there: anyone who reads it may be reminded. */
  canRemind: boolean;
  /** An open poll the viewer may end early (`closablePoll`, #6804). */
  canClosePoll: boolean;
  /**
   * The open sign-up, form or Find a time the viewer may close early
   * (`closableCardKind`, #7590), or absent.
   */
  closeCard?: ClosableCardKind | null;
  /** A message that can be passed on (`MessageActions.canForward`, #6524). */
  canForward: boolean;
  /**
   * Flag (#3921): the message's flag now, and whether it is in the audit
   * log, where Flag only takes one off (`flagChoices`). Absent where the
   * viewer may not flag it (`canFlagMessage`).
   */
  flag?: { current: ChatMessageFlag | null; inAuditLog: boolean };
  /** Add to agenda (#7689): the channel's next meeting takes the message. */
  canAddToAgenda?: boolean;
  /** Mention puts `@Name` in the draft: someone else's, where you can post. */
  canMention?: boolean;
  /** The GIF star (`messageGifToFavorite`): `add`, `remove`, or none. */
  gifFavorite?: "add" | "remove" | null;
  /** Time out the sender (#6006). */
  canTimeOut?: boolean;
  /** Mute the sender (#6334). */
  canMute?: boolean;
  /** The sender's name for Block's row ("Block Sam"), or `null` for none. */
  blockName?: string | null;
  on: {
    reply: () => void;
    thread: () => void;
    edit: () => void;
    copyText: () => void;
    togglePinned: () => void;
    markUnread: () => void;
    copyLink: () => void;
    /** Reminds the viewer of the message at a preset's time. */
    remind: (at: Date) => void;
    /** Opens the day and time pickers. */
    remindPick: () => void;
    report: () => void;
    delete: () => void;
    /** Asks, then closes the poll. */
    closePoll: () => void;
    /** Asks, then closes the sign-up, form or Find a time (#7590). */
    closeCard?: () => void;
    /** Asks where to forward it. */
    forward: () => void;
    /** Puts a flag on, changes it, or (`null`) takes it off. */
    flag?: (flag: ChatMessageFlag | null) => void;
    mention?: () => void;
    /** Puts the message on the channel's next meeting's agenda. */
    addToAgenda?: () => void;
    toggleGifFavorite?: () => void;
    removePreview?: () => void;
    /** Opens the timeout's form. */
    timeOut?: () => void;
    /** Opens the mute's form. */
    mute?: () => void;
    /** Asks, then blocks the sender. */
    block?: () => void;
  };
};

/**
 * The menu on a message (R6Menu, R15Messages), in the order both apps share
 * (`messageMenuRows` in `@repo/chat-core/message-menu`, which the phone's
 * press-and-hold sheet draws too): the rows used most, then More
 * with the rare ones, Report last. On the viewer's own message Edit takes
 * Reply's place and Delete takes Report's, in red. Delete is always drawn
 * last under a line of its own (`menuOrder`, the same on the phone), so a
 * moderator who may do both sees Report, a line, then Delete. Only what the
 * member may do is listed.
 *
 * Remind me opens today's times beside it (`MESSAGE_REMINDER_PRESETS`, the
 * ones the phone offers), each worked out as it is pressed, and then "Pick a
 * day and time". Only the viewer ever sees their reminders.
 *
 * An open poll's creator, and anyone who manages the channel, find Close
 * poll first in More (#6804); it asks before it ends the voting. A sign-up,
 * a form and a Find a time have Close sign-ups, Close form and Close Find a
 * time in its place (#7590), for the same people, asking today's question.
 *
 * Forward leads More's sharing rows, before Copy link, on the viewer's own
 * messages too (`spec/behavior/chat/README.md` § Forward). It asks only
 * where (`forward-picker.tsx`, #6524).
 *
 * A message with photos offers Download right after Copy text (#7567), so
 * a member needn't open the photo viewer to keep one.
 *
 * Today's other rows come too (#7590): Flag opens the flags beside it with
 * the current one ticked and Remove flag under a line; Mention, the GIF
 * star and Remove preview sit in More; Time out, Mute and Block sit with
 * Report, each only where its handler is given and the rule allows.
 */
export function messageMenu(input: MessageMenuInput): MenuEntry[] {
  const { on } = input;
  const photos = input.photos ?? [];
  const photo = photoToCopy(photos, input.pressedFileId ?? null);
  const rows = messageMenuRows({
    ...input,
    canCopyText: !!input.copyText,
    canCopyImage: photo !== null && canCopyImages(),
    canSavePhotos: photos.length > 0,
    closeCard: on.closeCard ? input.closeCard : null,
    canFlag: !!input.flag && !!on.flag,
    canMention: !!input.canMention && !!on.mention,
    canAddToAgenda: !!input.canAddToAgenda && !!on.addToAgenda,
    gifFavorite: on.toggleGifFavorite ? input.gifFavorite : null,
    canRemovePreview: input.actions.canRemovePreview && !!on.removePreview,
    canTimeOut: !!input.canTimeOut && !!on.timeOut,
    canMute: !!input.canMute && !!on.mute,
    canBlock: input.actions.canBlock && !!on.block,
    // Web keeps Forward leading More's sharing rows (the phone's sheet has
    // it in the main group, #7028).
    forwardIn: "rare",
  });
  const entry = (id: MessageMenuRowId): MenuEntry => {
    const label = MESSAGE_MENU_ROW_LABELS[id];
    switch (id) {
      case "edit":
        return {
          label,
          icon: "edit",
          onSelect: on.edit,
          movesFocus: true,
        };
      case "reply":
        return {
          label,
          icon: "reply",
          onSelect: on.reply,
          movesFocus: true,
        };
      case "replyInThread":
        return {
          label,
          icon: "thread",
          onSelect: on.thread,
          movesFocus: true,
        };
      case "copyText":
        return { label, icon: "copy", onSelect: on.copyText };
      case "copyImage":
        return {
          label,
          icon: "copy",
          onSelect: () => {
            if (photo) void copyImage(photo.url);
          },
        };
      case "savePhotos":
        return {
          label: savePhotosLabel({ app: "web" }, photos.length),
          track: "message-menu: save photos label",
          icon: "download",
          onSelect: () => downloadPhotos(photos, input.sentAt ?? null),
        };
      // R6Cards draws no control on the card, so closing a poll sits with
      // the rest in More (R6Menu), first, as the one thing done to the card.
      case "closePoll":
        return { label, icon: "lock", onSelect: on.closePoll };
      case "closeSignup":
      case "closeForm":
      case "closeFindTime":
        return {
          label,
          icon: "lock",
          onSelect: on.closeCard ?? noop,
        };
      case "flag":
        return flagEntry(input);
      case "mention":
        return {
          label,
          icon: "mention",
          onSelect: on.mention ?? noop,
        };
      case "favoriteGif":
        return {
          label,
          icon: "star",
          onSelect: on.toggleGifFavorite ?? noop,
        };
      case "unfavoriteGif":
        return {
          label,
          icon: "unstar",
          onSelect: on.toggleGifFavorite ?? noop,
        };
      case "removePreview":
        return {
          label,
          icon: "unlink",
          onSelect: on.removePreview ?? noop,
        };
      case "timeOut":
        return {
          label,
          icon: "timeOut",
          onSelect: on.timeOut ?? noop,
        };
      case "mute":
        return {
          label,
          icon: "mute",
          onSelect: on.mute ?? noop,
        };
      case "block":
        return {
          label: blockActionLabel(input.blockName ?? null),
          track: "message-menu: block action label",
          icon: "block",
          onSelect: on.block ?? noop,
          danger: isDangerRow(id),
        };
      case "pin":
        return {
          label,
          icon: "pin",
          onSelect: on.togglePinned,
        };
      case "unpin":
        return {
          label,
          icon: "unpin",
          onSelect: on.togglePinned,
        };
      case "remindMe":
        return remindEntry({
          label,
          onRemind: on.remind,
          onPick: on.remindPick,
        });
      case "addToAgenda":
        return {
          label,
          icon: "addToAgenda",
          onSelect: on.addToAgenda ?? noop,
        };
      case "markUnread":
        return {
          label,
          icon: "email",
          onSelect: on.markUnread,
        };
      case "forward":
        return { label, icon: "forward", onSelect: on.forward };
      case "copyLink":
        return { label, icon: "link", onSelect: on.copyLink };
      case "report":
        return { label, icon: "report", onSelect: on.report };
      case "delete":
        return {
          label,
          icon: "delete",
          onSelect: on.delete,
          danger: isDangerRow(id),
        };
    }
  };
  const main = rows.main.map(entry);
  const rare: MenuEntry[] = rows.rare.map(entry);
  if (rare.length > 0 && rows.last.length > 0) rare.push("separator");
  rare.push(...rows.last.map(entry));
  if (rare.length > 0) main.push("separator", moreEntry(rare));
  return main;
}

const noop = () => undefined;

/** The menu on a message whose files are still going up (`canStopSending`). */
export function sendingMenu(on: {
  /** Left out where it has no words. */
  copyText?: () => void;
  delete: () => void;
}): MenuEntry[] {
  const entries = {
    copyText: on.copyText && {
      label: MESSAGE_MENU_ROW_LABELS.copyText,
      icon: "copy",
      onSelect: on.copyText,
    },
    delete: {
      label: MESSAGE_MENU_ROW_LABELS.delete,
      icon: "delete",
      onSelect: on.delete,
      danger: isDangerRow("delete"),
    },
  } satisfies Partial<Record<MessageMenuRowId, MenuEntry>>;
  const { main, last } = SENDING_MENU_ROWS;
  return [...main, ...last].flatMap((id) => entries[id] ?? []);
}

/**
 * Flag's row (#3921): its choices beside it, in the order and with the
 * ticks `flagChoices` gives both apps.
 */
function flagEntry(input: MessageMenuInput): MenuEntry {
  const current = input.flag?.current ?? null;
  const pick = input.on.flag ?? noop;
  const choices = flagChoices(current, input.flag?.inAuditLog ?? false).map(
    (choice): MenuEntry =>
      choice === "separator"
        ? choice
        : {
            label:
              choice.kind === "remove"
                ? MESSAGE_MENU_WORDS.removeFlag
                : choice.label,
            track: "message-menu: remove flag",
            icon: choice.kind === "remove" ? "close" : "tag",
            checked: choice.kind === "flag" ? choice.checked : undefined,
            onSelect: () => pick(flagPicked(current, choice)),
          },
  );
  return {
    label: MESSAGE_MENU_WORDS.flag,
    // Report has the flag glyph, as today's menus give it.
    icon: "tag",
    onSelect: noop,
    submenu: choices,
  };
}

/**
 * Downloads a message's photos (#7567), each through the link the photo
 * viewer's Download uses: its signed URL, which the server sends as an
 * attachment (`spec/behavior/chat/README.md` § File and image uploads), so
 * nothing here opens a photo as a page. One link per photo, a moment apart:
 * a browser takes a burst of downloads from one click as a pop-up storm and
 * keeps only the first. Some still ask once to allow several, as they do
 * for Slack and Teams.
 *
 * A browser dates a download the day it was saved, and nothing a page does
 * changes that. In the desktop app each photo's date is handed to the shell
 * first (`datePhotoDownload`), which gives the saved file that modified time:
 * the photo's own capture time where its EXIF records one, else `sentAt`.
 */
export function downloadPhotos(
  photos: readonly Pick<ViewerImage, "url" | "filename">[],
  sentAt: string | null,
  deps: {
    doc?: Document;
    bridge?: DesktopBridge | null;
    fetchPhoto?: typeof fetch;
  } = {},
): void {
  const doc = deps.doc ?? document;
  const bridge = deps.bridge === undefined ? desktopBridge() : deps.bridge;
  const fetchPhoto = deps.fetchPhoto ?? fetch;
  const dates = bridge?.datePhotoDownload ? bridge : null;
  photos.forEach((photo, index) => {
    const click = () => {
      const link = doc.createElement("a");
      link.href = photo.url;
      link.download = photo.filename;
      link.rel = "noreferrer";
      link.style.display = "none";
      doc.body.appendChild(link);
      link.click();
      link.remove();
    };
    const save = dates
      ? () =>
          void photoDate(photo.url, sentAt, fetchPhoto)
            .then((date) => {
              if (date)
                dates.datePhotoDownload?.(photo.url, date.toISOString());
            })
            .finally(click)
      : click;
    if (index === 0) save();
    else setTimeout(save, index * timing.downloadGap);
  });
}

/** Where a JPEG's EXIF sits: the first segments, well inside this. */
const EXIF_READ_BYTES = 128 * 1024;

/**
 * When a photo was taken, from the EXIF at the head of its file (a range
 * read of the same signed URL), else when its message was sent; `null`
 * when neither is known.
 */
async function photoDate(
  url: string,
  sentAt: string | null,
  fetchPhoto: typeof fetch,
): Promise<Date | null> {
  try {
    const response = await fetchPhoto(url, {
      headers: { Range: `bytes=0-${EXIF_READ_BYTES - 1}` },
    });
    if (response.ok) {
      const head = new Uint8Array(await response.arrayBuffer());
      const taken = jpegExif(head.subarray(0, EXIF_READ_BYTES))?.taken;
      const date = taken ? captureDateToDate(taken) : null;
      if (date) return date;
    }
  } catch {
    // Unread: the sent time stands in.
  }
  const sent = sentAt ? new Date(sentAt) : null;
  return sent && !Number.isNaN(sent.getTime()) ? sent : null;
}
