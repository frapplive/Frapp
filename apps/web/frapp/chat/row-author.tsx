import type { ReactNode } from "react";
import type { MessageFlagView } from "@repo/chat-core/flags";
import type { ChatMessage } from "@repo/chat-core/types";
import { formatTimestampFull } from "@repo/formatting";
import { MESSAGE_WORDS } from "@repo/validation";
import { cn } from "../ui/cn";
import { EmojiText } from "@repo/ui/web/emoji";
import { Face } from "@repo/ui/web/face";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { HoverWord } from "@repo/ui/web/hover-word";
import { FaceHat, NameFlair } from "./flair";
import type { RowKit } from "./row-kit";
import { RUN_START_FACE_CLASS } from "./row-lead";
import { FlagCaption } from "./row-marks";

/** Who a row says sent it: their name, picture and colours. */
export type RowAuthor = ReturnType<RowKit["authorOf"]>;

type AuthorProps = {
  author: RowAuthor;
  /** Whether the author wears the season's flair (`useRowParts`). */
  flair: boolean;
  kit: RowKit;
};

/**
 * A sender's face or name, which opens their profile card floating beside
 * it (#3726; Paul, 2026-12-17), as Discord and X open a member's card from
 * either. Plain where no one is behind it (`authorProfileUserId`).
 */
function ProfileOpener({
  userId,
  kit,
  label,
  className,
  spoken = true,
  children,
}: {
  userId: string | null;
  kit: RowKit;
  label: string;
  className?: string;
  /** The name is read with the row; the face beside it isn't read twice. */
  spoken?: boolean;
  children: ReactNode;
}) {
  const { openProfile } = kit;
  if (!userId || !openProfile) {
    return <span className={cn("fr:flex", className)}>{children}</span>;
  }
  return (
    <button
      type="button"
      onClick={(event) => openProfile(userId, event.currentTarget)}
      aria-label={spoken ? undefined : MESSAGE_WORDS.openProfile(label)}
      tabIndex={spoken ? undefined : -1}
      className={cn(
        "fr:flex fr:cursor-pointer fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:hover:underline",
        FOCUS_CLASS,
        className,
      )}
    >
      {children}
    </button>
  );
}

/**
 * The sender's name, opening their profile. A role colour `roleColorOrNull`
 * passed, contrast-checked against the conversation's surfaces (#7189).
 */
function AuthorName({
  author,
  flair,
  kit,
  className,
}: AuthorProps & { className: string }) {
  return (
    <>
      <ProfileOpener
        userId={author.profileId ?? null}
        kit={kit}
        label={author.name}
        className={cn("fr:min-w-0 fr:text-text", className)}
      >
        <span
          data-slot="author-name"
          className="fr:truncate"
          style={author.roleColor ? { color: author.roleColor } : undefined}
        >
          <EmojiText text={author.name} />
        </span>
      </ProfileOpener>
      {flair ? <NameFlair candles={kit.flair?.candles ?? null} /> : null}
    </>
  );
}

/** Compact's name: one step above the words, at 700 (#6642). */
export function CompactName(props: AuthorProps) {
  return <AuthorName {...props} className="fr:text-title fr:font-bold" />;
}

/**
 * The sender's face. Cozy's tops its run; Bubbles' sits at the foot of its
 * gutter, as the phone's does.
 */
export function RowFace({
  author,
  flair,
  kit,
  atFoot = false,
}: AuthorProps & { atFoot?: boolean }) {
  return (
    <ProfileOpener
      userId={author.profileId ?? null}
      kit={kit}
      label={author.name}
      className={cn(
        !atFoot && "fr:self-start",
        !atFoot && RUN_START_FACE_CLASS,
      )}
      spoken={false}
    >
      {/* The face clips its picture, so the season's hat sits on a
          box around it (#6919). */}
      <span className="fr:relative fr:inline-grid" data-slot="row-face">
        <Face
          name={author.name}
          src={author.src}
          tint={author.tint}
          size="large"
        />
        {flair ? <FaceHat /> : null}
      </span>
    </ProfileOpener>
  );
}

/**
 * Cozy's name line, and Bubbles' over a run's first bubble: the name, then
 * the time. The viewer's own bubble is told by its side, so it shows the
 * time alone; a screen reader still hears whose it is, as the phone's row
 * says.
 */
export function RowByline({
  message,
  time,
  own = false,
  flag = null,
  ...who
}: AuthorProps & {
  message: ChatMessage;
  /** When it was sent, in the words its row read (`useLocalDay`). */
  time: string;
  /** Over the viewer's own bubble. */
  own?: boolean;
  /**
   * In Bubbles a flag rides this line, never the bubble's fill, where red
   * words on the chapter's colour can't be read (a flagged row always starts
   * a run).
   */
  flag?: MessageFlagView | null;
}) {
  return (
    <div
      data-slot="byline"
      // A long name and a day's time (#8536) wrap the time under the name
      // rather than cut the name short.
      className={cn(
        "fr:flex fr:flex-wrap fr:items-baseline fr:gap-x-2",
        own && "fr:self-end",
      )}
    >
      {own ? (
        <span className="fr:sr-only" data-slot="author-name">
          {who.author.name}
        </span>
      ) : (
        <AuthorName {...who} className="fr:text-body fr:font-semibold" />
      )}
      <HoverWord
        word={formatTimestampFull(message.created_at) ?? undefined}
        verbatim
      >
        <time
          dateTime={message.created_at}
          className="fr:shrink-0 fr:text-small fr:text-text-faint"
        >
          {time}
        </time>
      </HoverWord>
      {flag ? <FlagCaption flag={flag} under /> : null}
    </div>
  );
}
