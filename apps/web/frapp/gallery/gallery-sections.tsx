"use client";

import { LinkCard } from "@repo/ui/web/link-card";
import {
  FilesFailed,
  MessageFile,
  MessageGif,
  MessagePhoto,
  MessagePhotos,
} from "@repo/ui/web/message-files";
import {
  ReactionAdd,
  ReactionChip,
  ReactionRow,
  ReactionTotal,
} from "@repo/ui/web/reaction-chip";
import { ReplyBubble, ReplyLine } from "@repo/ui/web/reply-quote";
import { linkCardStates } from "@repo/ui/states/link-card";
import {
  messageFileStates,
  messageGifStates,
  messagePhotoStates,
  messageUploadStates,
} from "@repo/ui/states/message-files";
import { reactionChipStates } from "@repo/ui/states/reaction-chip";
import { DayFloat, DayLine, NewLine } from "@repo/ui/web/day-line";
import { dayLineStates } from "@repo/ui/states/day-line";
import { Bubble } from "@repo/ui/web/bubble";
import { ConversationSkeleton } from "@repo/ui/web/conversation-skeleton";
import { MessageFrame, MessageLead } from "@repo/ui/web/message-frame";
import { NoteBar } from "@repo/ui/web/note-bar";
import { FoldLine } from "@repo/ui/web/fold-line";
import { Recap, RecapFoot, RecapLine, RecapLoading } from "@repo/ui/web/recap";
import { Byline, LeadName } from "@repo/ui/web/byline";
import { ChannelFact } from "@repo/ui/web/channel-fact";
import { SuggestList } from "@repo/ui/web/suggest-list";
import {
  MessageCode,
  MessageLink,
  MessageMarks,
  MessageMention,
  MessageTitle,
  MessageWords,
} from "@repo/ui/web/message-words";
import { RecordPill } from "@repo/ui/web/record-pill";
import { RoleDot } from "@repo/ui/web/role-dot";
import { SenderFace } from "@repo/ui/web/sender-face";
import { bubbleStates } from "@repo/ui/states/bubble";
import { conversationSkeletonStates } from "@repo/ui/states/conversation-skeleton";
import { messageFrameStates } from "@repo/ui/states/message-frame";
import { noteBarStates } from "@repo/ui/states/note-bar";
import { foldLineStates } from "@repo/ui/states/fold-line";
import { recapStates, type RecapState } from "@repo/ui/states/recap";
import { ComposerClosed } from "../chat/composer-held";
import { DeclineDialog } from "../chat/decline-dialog";
import { RequestAnswer } from "../chat/request-pane";
import { RequestsRow } from "../chat/requests-pane";
import { SYSTEM_AVATAR_SRC } from "../chat/row-people";
import { FindableSection } from "../settings/findable-section";
import { NoticeStrip } from "@repo/ui/web/notice-strip";
import { ConversationRow } from "@repo/ui/web/conversation-row";
import { conversationRowStates } from "@repo/ui/states/conversation-row";
import { ThreadRow } from "@repo/ui/web/thread-row";
import { threadRowStates } from "@repo/ui/states/thread-row";
import { FoundMessage } from "@repo/ui/web/found-message";
import { foundMessageStates } from "@repo/ui/states/found-message";
import { LitWords } from "@repo/ui/web/lit";
import { litStates } from "@repo/ui/states/lit";
import { noticeStripStates } from "@repo/ui/states/notice-strip";
import { Notification } from "@repo/ui/web/notification";
import { notificationStates } from "@repo/ui/states/notification";
import { ReleaseLine } from "@repo/ui/web/release-line";
import { releaseLineStates } from "@repo/ui/states/release-line";
import { bylineStates } from "@repo/ui/states/byline";
import { channelFactStates } from "@repo/ui/states/channel-fact";
import {
  messageMarksStates,
  messageWordsStates,
} from "@repo/ui/states/message-words";
import { recordPillStates } from "@repo/ui/states/record-pill";
import { roleDotStates } from "@repo/ui/states/role-dot";
import { senderFaceStates } from "@repo/ui/states/sender-face";
import { MessageLine } from "@repo/ui/web/message-line";
import { messageLineStates } from "@repo/ui/states/message-line";
import { MessageNotice } from "@repo/ui/web/message-notice";
import { messageNoticeStates } from "@repo/ui/states/message-notice";
import { MovedInTile } from "@repo/ui/web/moved-in";
import { movedInStates } from "@repo/ui/states/moved-in";
import { NewPill } from "@repo/ui/web/new-pill";
import { newPillStates } from "@repo/ui/states/new-pill";
import { ReadLine } from "@repo/ui/web/read-mark";
import { readMarkStates } from "@repo/ui/states/read-mark";
import { ThreadSummary } from "@repo/ui/web/thread-summary";
import { threadSummaryStates } from "@repo/ui/states/thread-summary";
import { TypingRow } from "@repo/ui/web/typing-row";
import { typingRowStates } from "@repo/ui/states/typing-row";
import { UnreadPill } from "@repo/ui/web/unread-pill";
import { unreadPillStates } from "@repo/ui/states/unread-pill";
import { replyQuoteStates } from "@repo/ui/states/reply-quote";
import { useState, type ComponentProps, type ReactNode } from "react";
import { anyFilterRow, filtersOn } from "@repo/hooks/filter-rows";
import { findableStates } from "@repo/hooks/findable-states";
import {
  BETWEEN_WORDS,
  moreLabel,
  RUSH_BOUNTY_WORDS,
  STATUS_SYMBOLS,
} from "@repo/validation";
import { addButtonStates } from "@repo/ui/states/add-button";
import { addingStates } from "@repo/ui/states/adding";
import { OnHouseProvider } from "@repo/ui/web/stands-on";
import { buttonStates } from "@repo/ui/states/button";
import { chipStates } from "@repo/ui/states/chip";
import { iconButtonStates } from "@repo/ui/states/icon-button";
import { classCardStates } from "@repo/ui/states/class-card";
import { codeCardStates } from "@repo/ui/states/code-card";
import { codeStageStates } from "@repo/ui/states/code-stage";
import { composerQuoteStates } from "@repo/ui/states/composer-quote";
import { heldLineStates } from "@repo/ui/states/held-line";
import { waitingCardStates } from "@repo/ui/states/waiting-card";
import {
  SAMPLE_PICTURE,
  waitingGifStates,
  waitingUploadStates,
} from "@repo/ui/states/waiting-picture";
import { ComposerQuote } from "@repo/ui/web/composer-quote";
import { HeldLine } from "@repo/ui/web/held-line";
import { WaitingCard } from "@repo/ui/web/waiting-card";
import { UploadTiles, WaitingGif } from "@repo/ui/web/waiting-picture";
import { dayTicketStates, openedDayStates } from "@repo/ui/states/day-ticket";
import { decisionStates } from "@repo/ui/states/decision";
import { eventTicketStates } from "@repo/ui/states/event-ticket";
import { linkButtonStates } from "@repo/ui/states/link-button";
import { emptyLineStates } from "@repo/ui/states/empty-line";
import { emptyPlaceStates } from "@repo/ui/states/empty-place";
import { errorCardStates } from "@repo/ui/states/error-card";
import {
  skeletonControlStates,
  skeletonFaceStates,
  skeletonHeadingStates,
  skeletonLineStates,
  skeletonRowStates,
  skeletonTicketStates,
  skeletonWordsStates,
} from "@repo/ui/states/skeleton";
import { sectionHeaderStates } from "@repo/ui/states/section-header";
import { unreadStates } from "@repo/ui/states/unread";
import { checkboxStates } from "@repo/ui/states/checkbox";
import { faceStackStates } from "@repo/ui/states/face-stack";
import { faceStates } from "@repo/ui/states/face";
import { fileTileStates } from "@repo/ui/states/file-tile";
import { densityPictureStates } from "@repo/ui/states/density-picture";
import { kindMarkStates } from "@repo/ui/states/kind-mark";
import { figuresStates } from "@repo/ui/states/figures";
import { historyStates } from "@repo/ui/states/history";
import { nameCardStates } from "@repo/ui/states/name-card";
import {
  plateTileStates,
  plateStates,
  smallPlateStates,
} from "@repo/ui/states/plate";
import { noteStates } from "@repo/ui/states/note";
import { paperChipStates } from "@repo/ui/states/paper-chip";
import { personStates } from "@repo/ui/states/person";
import { pointStates } from "@repo/ui/states/points";
import {
  openedProspectStates,
  prospectCardStates,
} from "@repo/ui/states/prospect";
import { ballotStates, ballotStepsStates } from "@repo/ui/states/ballot";
import { ratingStates } from "@repo/ui/states/rating";
import { tallyStates, tallyTileStates } from "@repo/ui/states/tally";
import { questNoticeStates } from "@repo/ui/states/quest-board";
import {
  openedTaskStates,
  taskCardStates,
  taskStepStates,
  writtenTaskStates,
} from "@repo/ui/states/task-card";
import { ticketStates } from "@repo/ui/states/ticket";
import { wallDayStates } from "@repo/ui/states/wall";
import { Adding } from "@repo/ui/web/adding";
import { TickBox } from "@repo/ui/web/box";
import {
  CardButtons,
  CardDone,
  CardFoot,
  CardHead,
  CardLine,
  CardPart,
  CardQuote,
  CardSentence,
  CardThing,
  CardTitle,
  CardType,
  ChatCard,
} from "@repo/ui/web/chat-card";
import { ChatChoice, ChatChoices } from "@repo/ui/web/chat-choice";
import { ChatOffers } from "@repo/ui/web/chat-offer";
import { ForwardedCard } from "@repo/ui/web/forwarded-card";
import { ChatBackground } from "@repo/ui/web/chat-background";
import { PinnedMessage } from "@repo/ui/web/pinned-message";
import { ScheduledCount } from "@repo/ui/web/scheduled-count";
import { scheduledCountStates } from "@repo/ui/states/scheduled-count";
import { TimeAnswers } from "@repo/ui/web/time-answers";
import { chatChoiceStates } from "@repo/ui/states/chat-choice";
import { chatOfferStates } from "@repo/ui/states/chat-offer";
import {
  cardSentenceStates,
  cardThingStates,
  cardTypeStates,
} from "@repo/ui/states/chat-card";
import { forwardedCardStates } from "@repo/ui/states/forwarded-card";
import { chatBackgroundStates } from "@repo/ui/states/chat-background";
import { pinnedMessageStates } from "@repo/ui/states/pinned-message";
import { timeAnswersStates } from "@repo/ui/states/time-answers";
import { ClassCard } from "@repo/ui/web/class-card";
import { CodeCard } from "@repo/ui/web/code-card";
import { CodeStage } from "@repo/ui/web/code-stage";
import { DayTicket, OpenedDay } from "@repo/ui/web/day-ticket";
import { Decision } from "@repo/ui/web/decision";
import { EventTicket } from "@repo/ui/web/event-ticket";
import { FileTile } from "@repo/ui/web/file-tile";
import { DensityPicture } from "@repo/ui/web/density-picture";
import { type ShapeSetName, size } from "@repo/theme/tokens";
import { KindBar, KindDay, KindTicket } from "@repo/ui/web/kind-mark";
import { Figures } from "@repo/ui/web/figures";
import { History } from "@repo/ui/web/history";
import { NameCard } from "@repo/ui/web/name-card";
import { SmallPlate } from "@repo/ui/web/plate";
import { Note } from "@repo/ui/web/note";
import { PaperChip } from "@repo/ui/web/paper-chip";
import { Person } from "@repo/ui/web/person";
import { Point, Points } from "@repo/ui/web/points";
import {
  OpenedProspect,
  ProspectCard,
  ProspectFace,
  StageDot,
} from "@repo/ui/web/prospect";
import { Ballot, BallotSteps } from "@repo/ui/web/ballot";
import { Rating } from "@repo/ui/web/rating";
import {
  OpenedTask,
  TaskCard,
  TaskStep,
  WrittenTask,
} from "@repo/ui/web/task-card";
import { Tally, TallyTile } from "@repo/ui/web/tally";
import { QuestBoard, QuestNotice } from "@repo/ui/web/quest-board";
import { Ticket } from "@repo/ui/web/ticket";
import { Wall, WallDay, WallWeek } from "@repo/ui/web/wall";
import { Button } from "@repo/ui/web/button";
import { Checkbox, Radio } from "@repo/ui/web/checkbox";
import { Chip } from "@repo/ui/web/chip";
import { Emoji, EmojiText } from "@repo/ui/web/emoji";
import { Dialog } from "@repo/ui/web/dialog";
import { Face } from "@repo/ui/web/face";
import { FaceStack } from "@repo/ui/web/face-stack";
import { Glass } from "@repo/ui/web/glass";
import { Symbol } from "@repo/ui/web/symbol";
import { Viewer, ViewerClose } from "@repo/ui/web/viewer";
import { IconButton, IconLink } from "@repo/ui/web/icon-button";
import { ContextMenu, Menu, MoreMenu, type MenuEntry } from "@repo/ui/web/menu";
import { floatPanelClass } from "@repo/ui/web/float";
import {
  MenuHeading,
  MenuLine,
  menuRowClass,
  MenuRowBody,
  OptionBody,
} from "@repo/ui/web/menu-row";
import { FilterButton, NewButton, PaneHeader } from "../ui/pane-header";
import { ActiveFilterChips } from "@repo/ui/web/active-filter-chips";
import { FilterRowsBody } from "@repo/ui/web/filters";
import { Popover } from "@repo/ui/web/popover";
import { Group } from "@repo/ui/web/group";
import { RadioGroup, RadioPicture, RadioRow } from "@repo/ui/web/radio";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { LinkButton, WordLink } from "@repo/ui/web/link-button";
import { UnreadCount, UnreadDot } from "@repo/ui/web/unread";
import { AddButton } from "@repo/ui/web/add-button";
import { AddLine } from "@repo/ui/web/add-line";
import { Sortable, type SortableRow } from "@repo/ui/web/sortable";
import { Choice, Tabs, ViewSwitch } from "@repo/ui/web/segments";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { ErrorCard } from "@repo/ui/web/error-card";
import {
  Skeleton,
  SkeletonClassCards,
  SkeletonControl,
  SkeletonFace,
  SkeletonHeading,
  SkeletonLine,
  SkeletonRow,
  SkeletonTasks,
  SkeletonTicket,
  SkeletonWords,
} from "@repo/ui/web/skeleton";
import { ProgressBar } from "@repo/ui/web/progress";
import { lockedStates } from "@repo/ui/states/locked";
import { rowStates } from "@repo/ui/states/row";
import { menuRowStates, optionStates } from "@repo/ui/states/menu-row";
import { EMOJI_COLUMNS } from "@repo/chat-core/emoji";
import { suggestListStates } from "@repo/ui/states/suggest-list";
import {
  EMOJI_SECTIONS,
  emojiLineStates,
  emojiSectionsStates,
  skinToneStates,
} from "@repo/ui/states/emoji-grid";
import { gifGridStates } from "@repo/ui/states/gif-grid";
import {
  EmojiInHand,
  EmojiLine,
  EmojiSectionName,
  EmojiSections,
  NoEmoji,
  SkinToneButton,
  SkinTones,
} from "@repo/ui/web/emoji-grid";
import { GifGrid, GifPlaces } from "@repo/ui/web/gif-grid";
import { wordMarkStates } from "@repo/ui/states/word-mark";
import { StatusSymbol, WordMark } from "@repo/ui/web/word-mark";
import { StatusGlyph } from "@repo/ui/web/status";
import { Switch } from "@repo/ui/web/switch";
import { Picker } from "@repo/ui/web/picker";
import { Plate, PlatePicks, PlateRow, PlateTile } from "@repo/ui/web/plate";
import { LockedValue, ViewOnly } from "@repo/ui/web/locked";
import { errorToast, toast } from "@repo/ui/web/toast";
import { DraftRestored, useUnsavedGuard } from "@repo/ui/web/unsaved-guard";
import { CONTRAST_EXEMPT, CONTRAST_PAIRS, pairRatio } from "./contrast-pairs";
import { LONG_META, LONG_NAME, PEOPLE, Sample, Samples } from "./gallery-kit";
import { GroupsBetweenChapters } from "./gallery-groups";
import { Marks } from "./gallery-marks";
import { Intelligence } from "./gallery-intelligence";
import { Photos } from "./gallery-photos";
import { Start } from "./gallery-start";
import { AnswerPills } from "@repo/ui/web/answer-pills";
import { FactRow, Facts } from "@repo/ui/web/fact";
import { CopyButton } from "@repo/ui/web/copy-button";

/**
 * The gallery's sections: every component of the new web tree in every
 * state it has (#6445). Each section is named for its component in the
 * contract on the issue. The field set and the pickers are in
 * `gallery-fields.tsx`.
 */
export type GallerySection = { name: string; body: ReactNode };

const noop = () => {};

/** Two failures as the API client reports them, for the error card to read. */
const NO_ANSWER = Object.assign(new Error("Server error"), { status: 503 });

/** What a sample file's tile says: its letters, or the app's own mark. */
function tileSays({ says }: ComponentProps<typeof FileTile>) {
  return typeof says === "string"
    ? says
    : { mark: <Symbol name="document" size="regular" /> };
}

function Buttons() {
  const [pending, setPending] = useState(false);
  return (
    <Samples>
      {Object.entries(buttonStates).map(([state, { props, stands }]) => (
        <Sample key={state} label={state}>
          <OnHouseProvider value={stands?.onHouse ?? false}>
            <Button {...props} />
          </OnHouseProvider>
        </Sample>
      ))}
      <Sample label="pending: press it">
        <Button
          label="Save"
          variant="main"
          pending={pending}
          onClick={() => {
            setPending(true);
            window.setTimeout(() => setPending(false), 1600);
          }}
        />
      </Sample>
      {Object.entries(linkButtonStates).map(([state, { props }]) => (
        <Sample key={state} label={`a link ${state}`}>
          <LinkButton {...props} />
        </Sample>
      ))}
      <Sample label="New button">
        <NewButton thing="event" />
        <NewButton thing="task" size="small" />
      </Sample>
    </Samples>
  );
}

function IconButtons() {
  const [on, setOn] = useState(true);
  return (
    <Samples>
      {Object.entries(iconButtonStates).map(([state, { props, off }]) => (
        <Sample key={state} label={state}>
          <IconButton {...props} disabled={off} />
        </Sample>
      ))}
      {Object.entries(addButtonStates).map(([state, { props }]) => (
        <Sample key={state} label={`AddButton: ${state}`}>
          <AddButton {...props} />
        </Sample>
      ))}
      <Sample label="held: press to turn off">
        <IconButton
          symbol="pin"
          label="Pinned"
          aria-pressed={on}
          onClick={() => setOn(!on)}
        />
      </Sample>
      <Sample label="CopyButton: copies its value; a check for two seconds">
        <CopyButton
          value="cole.hartman@example.edu"
          label="Copy email"
          failed="Select the email and copy it manually."
        />
      </Sample>
      <Sample label="IconLink: a link that saves its file, drawn as an icon button">
        <IconLink
          symbol="download"
          label="Download"
          href="data:text/plain,Northfield"
          download="northfield.txt"
        />
      </Sample>
    </Samples>
  );
}

function Chips() {
  const [filter, setFilter] = useState(true);
  const [people, setPeople] = useState(["Jordan Ellis", "Tess Vaughn"]);
  return (
    <Samples>
      {Object.entries(chipStates).map(([state, { props }]) => (
        <Sample key={state} label={state}>
          <Chip {...props} />
        </Sample>
      ))}
      <Sample label="a toggle: press it">
        <Chip
          label="Unread"
          onPress={() => setFilter(!filter)}
          pressed={filter}
        />
      </Sample>
      <Sample label="picked: the X takes it away">
        {people.map((name) => (
          <Chip
            label={name}
            key={name}
            lead={
              <Face
                name={name}
                size="small"
                tint={PEOPLE.find((p) => p.name === name)?.tint}
              />
            }
            onRemove={() => setPeople(people.filter((p) => p !== name))}
            removeLabel={`Remove ${name}`}
          />
        ))}
        {people.length === 0 ? (
          <LinkButton
            label="Add people"
            onClick={() => setPeople(["Jordan Ellis", "Tess Vaughn"])}
          />
        ) : null}
      </Sample>
    </Samples>
  );
}

/**
 * Members' own emoji, drawn as Noto (#6735). Built from code points: Frapp's
 * own words carry no emoji, and these stand for a member's.
 */
const PARTY = String.fromCodePoint(0x1f389);
const FLAG = String.fromCodePoint(0x1f1fa, 0x1f1f8);
const FAMILY = String.fromCodePoint(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467);
/** Newer than the image set, so its image can't load: the system's glyph stays. */
const TOO_NEW = String.fromCodePoint(0x1faea);

function Emojis() {
  return (
    <Samples>
      <Sample label="in a member's words, at the words' size">
        <span className="fr:text-body">
          <EmojiText text={`Formal is on ${PARTY} see you there ${FAMILY}`} />
        </span>
        <span className="fr:text-heading">
          <EmojiText text={`Game day ${FLAG}`} />
        </span>
      </Sample>
      <Sample label="no image for it: the system's glyph">
        <span className="fr:text-body">
          <Emoji emoji={TOO_NEW} />
        </span>
      </Sample>
    </Samples>
  );
}

/** The cards a message can hold, in every state of what is on them. */
function MessageCards() {
  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      <Sample stack label="a poll: pick one">
        <ChatCard>
          <CardType>Poll</CardType>
          <CardTitle text="Which day works?" id="gallery-one" />
          <ChatChoices pick="one" titledBy="gallery-one">
            {Object.entries(chatChoiceStates).map(([state, { props: it }]) =>
              it.pick === "one" ? (
                <ChatChoice key={state} {...it} onClick={noop} />
              ) : null,
            )}
          </ChatChoices>
          <CardFoot end={null}>6 votes · Closes tonight</CardFoot>
        </ChatCard>
      </Sample>
      <Sample stack label="a poll that takes several, once it is over">
        <ChatCard>
          <CardType>Poll</CardType>
          <CardTitle text="What should we do?" id="gallery-any" />
          <ChatChoices pick="any" titledBy="gallery-any">
            {Object.entries(chatChoiceStates).map(([state, { props: it }]) =>
              it.pick === "any" ? (
                <ChatChoice key={state} {...it} onClick={noop} />
              ) : null,
            )}
          </ChatChoices>
          <CardFoot end={null}>6 votes · Closes tonight</CardFoot>
        </ChatCard>
      </Sample>
      <Sample stack label="a sign-up">
        <ChatCard>
          <CardType>Sign-up</CardType>
          <CardTitle text="Fun run volunteers" id="gallery-take" />
          <ChatChoices pick="take" titledBy="gallery-take">
            {Object.entries(chatChoiceStates).map(([state, { props: it }]) =>
              it.pick === "take" ? (
                <ChatChoice key={state} {...it} onClick={noop} />
              ) : null,
            )}
          </ChatChoices>
          <CardFoot end={<WordLink label="Export list" href="#" />}>
            You’re signed up for Finish line
          </CardFoot>
        </ChatCard>
      </Sample>
      {Object.entries(timeAnswersStates).map(([state, times]) => (
        <Sample key={state} stack label={`find a time, ${state}`}>
          <ChatCard>
            <CardType>Find a time</CardType>
            <CardTitle text="Winter retreat planning" />
            <TimeAnswers
              {...times}
              saidOf={() => [{ label: "Yes", names: "You and Maya" }]}
              onAnswer={noop}
              onMake={noop}
              foot="4 of 6 answered"
            />
          </ChatCard>
        </Sample>
      ))}
      {Object.entries(chatOfferStates).map(([state, { offers }]) => (
        <Sample key={state} stack label={`roles to join, ${state}`}>
          <ChatCard>
            <CardType>Role picker</CardType>
            <CardTitle text="Pick your interests" />
            <ChatOffers
              offers={offers.map((offer) =>
                offer.note
                  ? offer
                  : {
                      ...offer,
                      end: <Button label="Join" size="small" onClick={noop} />,
                    },
              )}
            />
          </ChatCard>
        </Sample>
      ))}
      {Object.entries(cardSentenceStates).map(([state, sentence]) => (
        <Sample key={state} stack label={state}>
          <ChatCard>
            <CardType>Points</CardType>
            <CardSentence {...sentence} />
            <CardQuote text="Weekly meeting" />
          </ChatCard>
        </Sample>
      ))}
      {Object.entries(cardTypeStates).map(([state, type]) => (
        <Sample key={state} stack label={state}>
          <ChatCard>
            <CardType {...type} />
            <CardSentence
              says={[
                { words: "Maya Kim" },
                { words: "logged", ink: "quiet" },
                { words: "2 hours" },
              ]}
            />
            <CardQuote text="Food bank" />
            {type.state.ink === "warn" ? (
              <CardButtons>
                <WordLink label="Review" href="#" />
              </CardButtons>
            ) : null}
          </ChatCard>
        </Sample>
      ))}
      <Sample stack label="a form you answered">
        <ChatCard>
          <CardType>Form</CardType>
          <CardTitle text="Formal RSVP" />
          <CardLine over="near">2 questions · Closes Thursday</CardLine>
          <CardDone>You answered</CardDone>
          <CardButtons>
            <Button label="Edit your answers" size="small" onClick={noop} />
          </CardButtons>
        </ChatCard>
      </Sample>
      <Sample stack label="minutes, in the color of their event's type">
        <ChatCard stripe="amber">
          <CardType>Minutes</CardType>
          <CardTitle text="Chapter" />
          <CardFoot end={<WordLink label="Open" href="#" />}>
            Sunday, November 29 · Chapter meeting
          </CardFoot>
        </ChatCard>
      </Sample>
      {Object.entries(cardThingStates).map(([state, { props: it }]) => (
        <Sample key={state} stack label={state}>
          <CardThing
            {...it}
            end={it.read === "ok" ? <WordLink label="Open" href="#" /> : null}
          />
        </Sample>
      ))}
      <Sample stack label="a card of rows">
        <ChatCard flush>
          <CardHead symbol="qrCode" title="Sign-ups today" count={2} />
          <CardPart rows>
            <Row
              title="Jordan Hale"
              meta="Sophomore"
              track="Gallery row"
              onOpen={noop}
            />
          </CardPart>
          <CardPart>
            <WordLink label="Show all" href="#" />
          </CardPart>
        </ChatCard>
      </Sample>
      {Object.entries(forwardedCardStates).map(([state, { props }]) => (
        <Sample key={state} stack label={state}>
          <ForwardedCard {...props}>
            <p className="fr:m-0 fr:text-body fr:text-text">
              Formal tickets are live.
            </p>
          </ForwardedCard>
        </Sample>
      ))}
      {Object.entries(pinnedMessageStates).map(([state, { props, unpins }]) => (
        <Sample key={state} stack label={state}>
          <PinnedMessage
            {...props}
            sentAt="2026-11-22T19:02:00Z"
            sentOn="Sunday, November 22, 2026 at 2:02 PM"
            onGo={() => toast({ line: "Go to the message" })}
            onUnpin={unpins ? () => toast({ line: "Unpinned" }) : undefined}
          >
            <p className="fr:m-0 fr:text-body fr:text-text">
              Formal tickets are live.
            </p>
          </PinnedMessage>
        </Sample>
      ))}
      {Object.entries(chatBackgroundStates).map(([state, background]) => (
        <Sample key={state} stack label={state}>
          <div className="fr:relative fr:h-photo fr:overflow-hidden fr:rounded-control">
            <ChatBackground background={background} />
          </div>
        </Sample>
      ))}
      {Object.entries(scheduledCountStates).map(([state, props]) => (
        <Sample key={state} stack label={state}>
          <ScheduledCount {...props} onOpen={noop} />
        </Sample>
      ))}
    </div>
  );
}

/** Every state its spec draws, two up where there is room. */
function Tickets() {
  return (
    <div className="fr:@container">
      <div className="fr:grid fr:grid-cols-1 fr:gap-5 fr:@two-up:grid-cols-2">
        {Object.entries(ticketStates).map(([state, { props }]) => (
          <Sample key={state} stack label={state}>
            <Ticket {...props} />
          </Sample>
        ))}
      </div>
    </div>
  );
}

const NEW_EVENT = eventTicketStates["a new one, with no type yet"]!.props;

/** What waits on somebody, in every state. */
function TaskCards() {
  return (
    <div className="fr:@container">
      <div className="fr:grid fr:grid-cols-1 fr:gap-5 fr:@two-up:grid-cols-2">
        {Object.entries(taskCardStates).map(([state, { props: card }]) => (
          <Sample key={state} stack label={state}>
            <TaskCard
              {...card}
              lead={
                card.lead && (
                  <Face
                    name="Devin Okafor"
                    size={card.small ? "small" : "medium"}
                  />
                )
              }
              end={card.end && <Face name="Sam Abernathy" size="small" />}
            />
          </Sample>
        ))}
      </div>
    </div>
  );
}

/** A sign-up form's code, on its card and with the window to itself. */
function Codes() {
  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      {Object.entries(codeCardStates).map(([state, { props }]) => (
        <Sample key={state} stack label={state}>
          <CodeCard {...props} />
        </Sample>
      ))}
      {Object.entries(codeStageStates).map(([state, { props }]) => (
        <Sample key={state} stack label={`${state}, full screen`}>
          <CodeStage {...props} />
        </Sample>
      ))}
    </div>
  );
}

/** What stands in the message box over the words, or in their place. */
function MessageBoxParts() {
  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      {Object.entries(composerQuoteStates).map(([state, { props }]) => (
        <Sample key={state} stack label={state}>
          <ComposerQuote {...props} onRemove={noop} />
        </Sample>
      ))}
      {Object.entries(waitingCardStates).map(([state, { props }]) => (
        <Sample key={state} stack label={state}>
          <WaitingCard
            {...props}
            popKey={state}
            onEdit={noop}
            onRemove={noop}
          />
        </Sample>
      ))}
      {Object.entries(waitingCardStates)
        .slice(0, 1)
        .map(([state, { props }]) => (
          <Sample key={state} stack label={`${state}, its form open`}>
            <WaitingCard
              {...props}
              editing
              popKey={state}
              onEdit={noop}
              onRemove={noop}
            />
          </Sample>
        ))}
      {Object.entries(waitingGifStates).map(([state, gif]) => (
        <Sample key={state} stack label={state}>
          <WaitingGif
            {...gif}
            popKey={state}
            picking={false}
            onChange={noop}
            onRemove={noop}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- a data URI sample. */}
            <img
              src={gif.picture.url}
              alt=""
              className="fr:block fr:size-full fr:object-cover"
            />
          </WaitingGif>
        </Sample>
      ))}
      {Object.entries(waitingUploadStates).map(
        ([state, { upload, retries }]) => (
          <Sample key={state} stack label={state}>
            <UploadTiles
              uploads={[upload]}
              onRemove={noop}
              onRetry={retries ? noop : undefined}
            />
          </Sample>
        ),
      )}
      {Object.entries(heldLineStates).map(([state, { props }]) => (
        <Sample key={state} stack label={state}>
          <HeldLine {...props} />
        </Sample>
      ))}
    </div>
  );
}

/** A picture for the parts of a message that hold one. */
function SamplePicture() {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a data URI sample.
    <img
      src={SAMPLE_PICTURE}
      alt=""
      className="fr:block fr:size-full fr:object-cover"
    />
  );
}

/** What a message draws around its words, in every state. */
function MessageParts() {
  const replyLine = { from: size.faceLarge / 2, to: size.faceLarge + 12 };
  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      {Object.entries(replyQuoteStates).map(([state, { quote }]) => (
        <Sample key={state} stack label={`a reply's quote, ${state}`}>
          <div className="fr:relative">
            <ReplyLine {...replyLine} quote={quote} onOpen={noop} />
          </div>
          <ReplyBubble quote={quote} onOpen={noop} />
        </Sample>
      ))}
      <Sample stack label="reactions">
        <ReactionRow>
          {Object.entries(reactionChipStates).map(([state, chip]) => (
            <ReactionChip key={state} {...chip} who={state} onClick={noop} />
          ))}
          {Object.entries(reactionChipStates)
            .slice(0, 1)
            .map(([state, { emoji, count, label }]) => (
              <ReactionTotal
                key={state}
                emoji={emoji}
                count={count}
                label={label}
              />
            ))}
          <ReactionAdd label="Add a reaction" />
        </ReactionRow>
      </Sample>
      {Object.entries(messagePhotoStates).map(([state, photo]) => (
        <Sample key={state} stack label={state}>
          <MessagePhoto {...photo} name={state} onOpen={noop}>
            <SamplePicture />
          </MessagePhoto>
        </Sample>
      ))}
      {Object.entries(messageUploadStates).map(([state, upload]) => (
        <Sample key={state} stack label={`a photo and a file ${state}`}>
          <MessagePhotos>
            <MessagePhoto name={state} upload={{ ...upload, onRetry: noop }}>
              <SamplePicture />
            </MessagePhoto>
          </MessagePhotos>
          <MessageFile
            name="Formal budget.xlsx"
            size="48 KB"
            upload={{ ...upload, onRetry: noop }}
          />
        </Sample>
      ))}
      {Object.entries(messageGifStates).map(([state, gif]) => (
        <Sample key={state} stack label={state}>
          <MessageGif {...gif} onToggle={noop}>
            <SamplePicture />
          </MessageGif>
        </Sample>
      ))}
      {Object.entries(messageFileStates).map(([state, file]) => (
        <Sample key={state} stack label={state}>
          <MessageFile {...file} href="#file" />
        </Sample>
      ))}
      <Sample stack label="files that couldn't be read">
        <FilesFailed count={2} />
      </Sample>
      {Object.entries(linkCardStates).map(([state, { props, picture }]) => (
        <Sample key={state} stack label={state}>
          <LinkCard
            {...props}
            href="#link"
            picture={
              picture === "none" ? undefined : picture === "there" ? (
                <SamplePicture />
              ) : null
            }
          />
        </Sample>
      ))}
    </div>
  );
}

const SENT_AT = "2026-12-28T16:12:00Z";
/** The room a conversation gives a bubble. */
const STACK_CLASS = "fr:@container fr:flex fr:w-full fr:flex-col";

/** Who sent a message, its words and what stands in them, and its bubble. */
function SentMessages() {
  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      {Object.entries(senderFaceStates).map(([state, face]) => (
        <Sample key={state} label={state}>
          <SenderFace {...face} onOpen={noop} />
        </Sample>
      ))}
      {Object.entries(bylineStates).map(([state, byline]) => (
        <Sample key={state} stack label={state}>
          <Byline {...byline} sentAt={SENT_AT} onOpen={noop} />
        </Sample>
      ))}
      {Object.entries(messageWordsStates).map(([state, words]) => (
        <Sample key={state} stack label={state}>
          <MessageWords {...words}>Practice moved to the lawn</MessageWords>
        </Sample>
      ))}
      <Sample stack label="a name before the words">
        <MessageWords lead={<LeadName name="Jordan Hale" onOpen={noop} />}>
          Practice moved to the lawn
        </MessageWords>
      </Sample>
      <Sample stack label="what can stand in the words">
        <MessageWords>
          <MessageTitle level={1}>A heading</MessageTitle>
          <MessageTitle level={2}>A title</MessageTitle>
          <MessageTitle level={3}>A small title</MessageTitle>
          <MessageMention onOpen={noop}>@Maya Kim</MessageMention>, see{" "}
          <MessageLink href="https://example.com">the plan</MessageLink> and{" "}
          <MessageCode>row 4</MessageCode>
        </MessageWords>
      </Sample>
      {Object.entries(recordPillStates).map(([state, pill]) => (
        <Sample key={state} stack label={state}>
          <MessageWords>
            <RecordPill {...pill} href={pill.quiet ? undefined : "#"} />
          </MessageWords>
        </Sample>
      ))}
      {Object.entries(messageMarksStates).map(([state, marks]) => (
        <Sample key={state} stack label={state}>
          <MessageMarks {...marks} />
        </Sample>
      ))}
      {Object.entries(bubbleStates).map(([state, bubble]) => (
        <Sample key={state} stack label={`a bubble: ${state}`}>
          <div className={STACK_CLASS}>
            <Bubble {...bubble}>
              <MessageWords own={bubble.own}>
                Practice moved to the lawn
              </MessageWords>
            </Bubble>
          </div>
        </Sample>
      ))}
      {Object.entries(messageFrameStates).map(([state, frame]) => (
        <Sample key={state} stack label={`a row: ${state}`}>
          <div role="list" className="fr:w-full fr:px-2.5">
            <MessageFrame {...frame}>
              <MessageLead {...frame}>
                {frame.startsRun && frame.density !== "compact" ? (
                  <SenderFace name="Jordan Hale" onOpen={noop} />
                ) : null}
              </MessageLead>
              <MessageWords quiet={frame.quiet}>
                Practice moved to the lawn
              </MessageWords>
            </MessageFrame>
          </div>
        </Sample>
      ))}
      {Object.entries(conversationSkeletonStates).map(([state, loads]) => (
        <Sample key={state} stack label={`messages loading: ${state}`}>
          <div className="fr:flex fr:h-ticket-next fr:w-full fr:flex-col">
            <ConversationSkeleton {...loads} />
          </div>
        </Sample>
      ))}
      {Object.entries(noteBarStates).map(([state, note]) => (
        <Sample key={state} stack label={`a note over the box: ${state}`}>
          <div className="fr:w-full">
            <NoteBar {...note} />
          </div>
        </Sample>
      ))}
      {Object.entries(recapStates).map(([state, recap]) => (
        <Sample key={state} stack label={`while you were away: ${state}`}>
          <div className="fr:w-full">
            <RecapSample {...recap} />
          </div>
        </Sample>
      ))}
      <Sample stack label="while you were away: loading">
        <div className="fr:w-full">
          <Recap small {...recapStates["in a sidebar"]!}>
            <RecapLoading small label="Loading what you missed" />
          </Recap>
        </div>
      </Sample>
      {Object.entries(foldLineStates).map(([state, line]) => (
        <Sample key={state} stack label={`a line that folds: ${state}`}>
          <div className="fr:w-full">
            <FoldLine {...line} />
          </div>
        </Sample>
      ))}
      {Object.entries(noticeStripStates).map(([state, notice]) => (
        <Sample key={state} stack label={`a notice: ${state}`}>
          <div className="fr:w-full">
            <NoticeStrip
              {...notice}
              asks={<Button size="small" variant="main" label="Open" />}
            />
          </div>
        </Sample>
      ))}
      {Object.entries(notificationStates).map(([state, item]) => (
        <Sample key={state} stack label={`a notification: ${state}`}>
          <div className="fr:w-full">
            <Notification
              item={item}
              crest={SYSTEM_AVATAR_SRC}
              onPress={() => {}}
            />
          </div>
        </Sample>
      ))}
      {Object.entries(releaseLineStates).map(([state, change]) => (
        <Sample key={state} stack label={`what's new: ${state}`}>
          <ReleaseLine {...change} />
        </Sample>
      ))}
      {Object.entries(conversationRowStates).map(([state, row]) => (
        <Sample key={state} stack label={`a conversation: ${state}`}>
          <div className="fr:w-full">
            <ConversationRow {...row} onClick={() => {}} />
          </div>
        </Sample>
      ))}
      {Object.entries(threadRowStates).map(([state, row]) => (
        <Sample key={state} stack label={`a thread's row: ${state}`}>
          <ul className="fr:m-0 fr:w-full fr:list-none fr:p-0">
            <ThreadRow {...row} onClick={() => {}} />
          </ul>
        </Sample>
      ))}
      {Object.entries(foundMessageStates).map(([state, found]) => (
        <Sample key={state} stack label={`a message found: ${state}`}>
          <div className="fr:w-full">
            <FoundMessage {...found} onClick={() => {}} />
          </div>
        </Sample>
      ))}
      {Object.entries(litStates).map(([state, found]) => (
        <Sample key={state} stack label={`searched words: ${state}`}>
          <p className="fr:m-0 fr:text-label fr:text-text-muted">
            <LitWords {...found} />
          </p>
        </Sample>
      ))}
    </div>
  );
}

/** What a channel is set to, and a role's color before its name. */
function ChannelFacts() {
  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      {Object.entries(channelFactStates).map(([state, fact]) => (
        <Sample key={state} stack label={state}>
          <dl>
            <ChannelFact {...fact}>
              {fact.answer === "control" ? <PaperChip word="Yes" /> : null}
            </ChannelFact>
          </dl>
        </Sample>
      ))}
      {Object.entries(roleDotStates).map(([state, dot]) => (
        <Sample key={state} label={state}>
          <RoleDot {...dot} />
        </Sample>
      ))}
    </div>
  );
}

/** The lines between messages and under them, and what floats over them. */
function MessageLines() {
  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      {Object.entries(messageLineStates).map(([state, { props: it }]) => (
        <Sample key={state} stack label={state}>
          <MessageLine {...it} />
        </Sample>
      ))}
      {Object.entries(threadSummaryStates).map(([state, thread]) => (
        <Sample key={state} stack label={`a thread, ${state}`}>
          <ThreadSummary {...thread} onClick={noop} />
        </Sample>
      ))}
      {Object.entries(readMarkStates).map(([state, mark]) => (
        <Sample key={state} stack label={`a direct message, ${state}`}>
          <ReadLine {...mark} />
        </Sample>
      ))}
      {Object.entries(typingRowStates).map(([state, { props: it }]) => (
        <Sample key={state} stack label={`typing: ${state}`}>
          <TypingRow {...it} />
        </Sample>
      ))}
      {Object.entries(dayLineStates).map(([state, label]) => (
        <Sample key={state} stack label={state}>
          <DayLine label={label} />
          <div className="fr:flex">
            <DayFloat label={label} />
          </div>
        </Sample>
      ))}
      <Sample stack label="where what is new starts">
        <NewLine />
      </Sample>
      {Object.entries(messageNoticeStates).map(([state, { props: it }]) => (
        <Sample key={state} label={state}>
          <MessageNotice {...it} />
        </Sample>
      ))}
      {Object.entries(newPillStates).map(([state, pill]) => (
        <Sample key={state} label={`new messages: ${state}`}>
          <NewPill {...pill} onJump={noop} onMarkRead={noop} />
        </Sample>
      ))}
      {Object.entries(unreadPillStates).map(([state, pill]) => (
        <Sample key={state} label={`an unread channel: ${state}`}>
          <UnreadPill {...pill} onClick={noop} />
        </Sample>
      ))}
      {Object.entries(movedInStates).map(([state, member]) => (
        <Sample key={state} stack label={state}>
          <MovedInTile {...member} />
        </Sample>
      ))}
    </div>
  );
}

/** A meeting by its day, a class, and a file, as Resources draws them. */
function ResourceCards() {
  return (
    <div className="fr:@container">
      <div className="fr:grid fr:grid-cols-1 fr:gap-5 fr:@two-up:grid-cols-2">
        {Object.entries(dayTicketStates).map(([state, { props }]) => (
          <Sample key={state} stack label={state}>
            <DayTicket {...props} />
          </Sample>
        ))}
        {Object.entries(classCardStates).map(([state, { props }]) => (
          <Sample key={state} stack label={state}>
            <ClassCard {...props} />
          </Sample>
        ))}
        {Object.entries(fileTileStates).map(([state, { props }]) => (
          <Sample key={state} label={state}>
            <FileTile {...props} says={tileSays(props)} />
          </Sample>
        ))}
        {Object.entries(kindMarkStates).map(([state, props]) => (
          <Sample key={state} label={state}>
            <KindTicket {...props} />
            <KindBar {...props} />
            <KindDay {...props} day={SAMPLE_DAY} />
          </Sample>
        ))}
      </div>
    </div>
  );
}

/** The day the gallery's day marks are for. */
const SAMPLE_DAY = { date: "19", month: "Dec" };

/** The bounty board (#9507): every notice state, pinned to one board. */
function QuestBoards() {
  return (
    <QuestBoard title={RUSH_BOUNTY_WORDS.board}>
      {Object.entries(questNoticeStates).map(([state, { props }]) => (
        <QuestNotice key={state} {...props} />
      ))}
    </QuestBoard>
  );
}

function Tallies() {
  return (
    <div className="fr:@container">
      <div className="fr:grid fr:grid-cols-1 fr:gap-5 fr:@two-up:grid-cols-2">
        {Object.entries(tallyStates).map(([state, { props }]) => (
          <Sample key={state} stack label={state}>
            <Tally {...props} />
          </Sample>
        ))}
        {Object.entries(tallyTileStates).map(([state, { props }]) => (
          <Sample key={state} stack label={state}>
            <TallyTile {...props} />
          </Sample>
        ))}
      </div>
    </div>
  );
}

/** A meeting's minutes: its ticket opened, and each part, in every state. */
function MinutesParts() {
  return (
    <div className="fr:@container">
      <div className="fr:grid fr:grid-cols-1 fr:gap-5 fr:@two-up:grid-cols-2">
        {Object.entries(openedDayStates).map(([state, { props: opened }]) => (
          <Sample key={state} stack label={state}>
            <OpenedDay
              {...opened}
              day={
                "mark" in opened.day
                  ? { mark: <Symbol name="calendar" /> }
                  : opened.day
              }
              faces={
                opened.faces && <Face name="Aaron Whitfield" size="small" />
              }
              menu={opened.menu && <CornerButton />}
            >
              {opened.children && <PaperChip word="Everyone" />}
            </OpenedDay>
          </Sample>
        ))}
        {Object.entries(decisionStates).map(([state, { props: decided }]) => (
          <Sample key={state} stack label={state}>
            <Decision {...decided}>
              {decided.children && <PaperChip word="Passed 5 to 1" />}
            </Decision>
          </Sample>
        ))}
        {Object.entries(writtenTaskStates).map(
          ([state, { props: written }]) => (
            <Sample key={state} stack label={state}>
              <WrittenTask
                {...written}
                lead={<TickBox state="free" />}
                menu={written.menu && <CornerButton />}
              >
                {written.children && <PaperChip word="Devin Okafor" />}
              </WrittenTask>
            </Sample>
          ),
        )}
        <Sample stack label="lines">
          <Points>
            {Object.entries(pointStates).map(([state, { props }]) => (
              <Point key={state} {...props} />
            ))}
          </Points>
        </Sample>
        {Object.entries(addingStates).map(([state, { props }]) => (
          <Sample key={state} stack label={state}>
            <Adding {...props} />
          </Sample>
        ))}
      </div>
    </div>
  );
}

/** The button a colored card has at its corner. */
function CornerButton() {
  return (
    <IconButton symbol="close" surface="card" label="Close" onClick={noop} />
  );
}

const ticketMenu: MenuEntry[] = [
  { label: "Edit", icon: "edit", onSelect: noop },
];

/** An event opened: its ticket, in every state. */
function EventTickets() {
  return (
    <div className="fr:@container">
      <div className="fr:grid fr:grid-cols-1 fr:gap-5 fr:@two-up:grid-cols-2">
        {Object.entries(eventTicketStates).map(([state, drawn]) => (
          <Sample key={state} stack label={state}>
            <EventTicket
              {...drawn.props}
              menu={
                drawn.props.menu && (
                  <MoreMenu size="small" label="More" entries={ticketMenu} />
                )
              }
            />
          </Sample>
        ))}
      </div>
    </div>
  );
}

/** A task opened, in every state, and every step one can have. */
function OpenedTasks() {
  return (
    <div className="fr:@container">
      <div className="fr:grid fr:grid-cols-1 fr:gap-5 fr:@two-up:grid-cols-2">
        {Object.entries(openedTaskStates).map(([state, drawn]) => (
          <Sample key={state} stack label={state}>
            <OpenedTask
              {...drawn.props}
              lead={
                drawn.props.lead && <Face name="Devin Okafor" size="medium" />
              }
              menu={
                drawn.props.menu && (
                  <IconButton symbol="close" label="Close" onClick={noop} />
                )
              }
            >
              {drawn.props.children &&
                Object.entries(taskStepStates).map(([step, { props }]) => (
                  <TaskStep key={step} {...props} />
                ))}
            </OpenedTask>
          </Sample>
        ))}
      </div>
    </div>
  );
}

const SOMEBODY = prospectCardStates["one to reach out to"]!.props;

/** Somebody the chapter is getting to know: on a list or a board, and opened. */
function Prospects() {
  return (
    <div className="fr:@container">
      <div className="fr:grid fr:grid-cols-1 fr:gap-5 fr:@two-up:grid-cols-2">
        {Object.entries(prospectCardStates).map(([state, { props }]) => (
          <Sample key={state} stack label={state}>
            <ProspectCard {...props} />
          </Sample>
        ))}
        {Object.entries(openedProspectStates).map(([state, drawn]) => (
          <Sample key={state} stack label={`${state}, opened`}>
            <OpenedProspect
              {...drawn.props}
              menu={drawn.props.menu && <CornerButton />}
            />
          </Sample>
        ))}
        <Sample label="in a row, in a table, and a stage's own dot">
          <ProspectFace {...SOMEBODY} />
          <ProspectFace {...SOMEBODY} small />
          <StageDot {...SOMEBODY} />
        </Sample>
        {Object.entries(ratingStates).map(([state, { props }]) => (
          <Sample key={state} label={`a rating: ${state}`}>
            <Rating {...props} />
          </Sample>
        ))}
      </div>
    </div>
  );
}

/** Somebody the chapter is voting on, and how far through them it is. */
function Ballots() {
  return (
    <Samples>
      {Object.entries(ballotStates).map(([state, drawn]) => (
        <Sample key={state} stack label={state}>
          <Ballot
            {...drawn.props}
            facts={drawn.props.facts?.map((fact) => ({
              ...fact,
              symbol: <Symbol name="people" size="regular" />,
            }))}
          />
        </Sample>
      ))}
      {Object.entries(ballotStepsStates).map(([state, { props }]) => (
        <Sample key={state} stack label={state}>
          <BallotSteps {...props} />
        </Sample>
      ))}
    </Samples>
  );
}

/** What members say about somebody, and what has happened with them. */
function NotesAndHistory() {
  return (
    <Samples>
      {Object.entries(noteStates).map(([state, drawn]) => (
        <Sample key={state} stack label={state}>
          <Note
            {...drawn.props}
            face={<Face name="Devin Okafor" size="medium" />}
            menu={drawn.props.menu && <CornerButton />}
          />
        </Sample>
      ))}
      {Object.entries(historyStates).map(([state, drawn]) => (
        <Sample key={state} stack label={state}>
          <History
            items={drawn.props.items.map((item) => ({
              ...item,
              symbol: <Symbol name="people" size="regular" />,
              end: item.end && <Symbol name="lock" size="small" />,
            }))}
          />
        </Sample>
      ))}
    </Samples>
  );
}

/** What a form picks from, on the ticket it fills in. */
function PaperChips() {
  return (
    <Samples>
      <Sample stack label="a type, or who may read it, on a ticket">
        <EventTicket {...NEW_EVENT}>
          <div className="fr:flex fr:flex-wrap fr:gap-2">
            {Object.entries(paperChipStates).map(([state, { props }]) => (
              <PaperChip key={state} {...props} />
            ))}
          </div>
        </EventTicket>
      </Sample>
    </Samples>
  );
}

function Walls() {
  return (
    <Samples>
      {Object.entries(wallDayStates).map(([state, { props }]) => (
        <Sample key={state} stack label={state}>
          <Wall month="December" letters={["S"]}>
            <WallWeek>
              <WallDay {...props} />
            </WallWeek>
          </Wall>
        </Sample>
      ))}
    </Samples>
  );
}

function NameCards() {
  return (
    <div className="fr:@container">
      <div className="fr:grid fr:grid-cols-1 fr:gap-5 fr:@two-up:grid-cols-2">
        {Object.entries(nameCardStates).map(([state, { props: card }]) => (
          <Sample key={state} stack label={state}>
            <NameCard
              {...card}
              face={<Face name={card.name} size="card" />}
              menu={card.menu && <CornerButton />}
            />
          </Sample>
        ))}
      </div>
    </div>
  );
}

function Plates() {
  const [on, setOn] = useState(true);
  const [role, setRole] = useState("new");
  return (
    <div className="fr:@container">
      <div className="fr:grid fr:grid-cols-1 fr:gap-5 fr:@two-up:grid-cols-2">
        {Object.entries(plateStates).map(([state, { props, rows }]) => (
          <Sample key={state} stack label={state}>
            <Plate {...props}>
              {rows.map((row) => (
                <PlateRow key={row.label} {...row} />
              ))}
            </Plate>
          </Sample>
        ))}
        {PLATE_COLOURS.map((colour) => (
          <Sample key={colour} stack label={`controls on ${colour}`}>
            <Plate
              color={colour}
              name="Join link"
              end={
                <Switch
                  label={`Join link on ${colour}`}
                  track="Gallery: plate end"
                  checked={on}
                  onCheckedChange={setOn}
                />
              }
            >
              {Object.entries(plateTileStates).map(([state, { props }]) => (
                <PlateTile key={state} {...props} />
              ))}
              <PlatePicks>
                <Picker<string>
                  size="chip"
                  label="How long"
                  value={role}
                  options={[
                    { value: "new", label: "1 hour" },
                    { value: "alum", label: "2 hours" },
                  ]}
                  onChange={setRole}
                />
              </PlatePicks>
              <PlateRow label="They join as">
                <Picker<string>
                  size="chip"
                  align="end"
                  label="They join as"
                  value={role}
                  options={[
                    { value: "new", label: "New Member" },
                    { value: "alum", label: "Alumni" },
                  ]}
                  onChange={setRole}
                />
              </PlateRow>
              <PlateRow label="Ends on its own">
                <Switch
                  label={`Ends on its own on ${colour}`}
                  track="Gallery: plate row"
                  checked={!on}
                  onCheckedChange={(off) => setOn(!off)}
                />
              </PlateRow>
              <PlateRow label="School">
                <LockedValue>Westfield University</LockedValue>
              </PlateRow>
            </Plate>
          </Sample>
        ))}
        {Object.entries(smallPlateStates).map(([state, { props }]) => (
          <Sample key={state} stack label={state}>
            <SmallPlate {...props} />
          </Sample>
        ))}
      </div>
    </div>
  );
}

/** The colors its states are drawn in: a bright one, a dark one, and none of its own. */
const PLATE_COLOURS = [
  ...new Set(Object.values(plateStates).map(({ props }) => props.color)),
];

function FiguresAndPeople() {
  return (
    <Samples>
      {Object.entries(figuresStates).map(([state, { props }]) => (
        <Sample key={state} stack label={state}>
          <Figures {...props} />
        </Sample>
      ))}
      {Object.entries(personStates).map(([state, { props: person }]) => (
        <Sample key={state} label={state}>
          <Person {...person} face={<Face name={person.name} size="strip" />} />
        </Sample>
      ))}
    </Samples>
  );
}

function FactRows() {
  return (
    <Samples>
      <Sample stack label="read, added to, hidden, opened and copied">
        <Facts label="Facts">
          <FactRow label="Pledge class" value="Fall 2024" />
          <FactRow label="Hometown" value={null} onPress={noop} />
          <FactRow
            label="Birthday"
            value="April 12"
            mark={{ symbol: "hidden", word: "Only you see this" }}
            onPress={noop}
          />
          <FactRow
            label="Points"
            value="212"
            word="3rd of 47"
            opens
            onPress={noop}
          />
          <FactRow
            label="Email"
            value={`${LONG_NAME.toLowerCase().replaceAll(" ", ".")}@example.com`}
            href="mailto:someone@example.com"
            copy={{
              value: "someone@example.com",
              label: "Copy email",
              failed: "Couldn't copy the email",
            }}
          />
        </Facts>
      </Sample>
    </Samples>
  );
}

function StatusSymbols() {
  return (
    <Samples>
      <Sample label="every status, with its own word">
        {STATUS_SYMBOLS.map((status) => (
          <StatusSymbol key={status} status={status} />
        ))}
      </Sample>
      <Sample label="a screen's own words">
        <StatusSymbol status="done" word="Here" />
        <StatusSymbol status="done" word="Approved" />
        <StatusSymbol status="waiting" word="Waiting for approval" />
        <StatusSymbol status="absent" word="Missed" />
      </Sample>
      <Sample label="with a second line">
        <StatusSymbol
          status="absent"
          word="Not approved"
          detail="Luke Anders · Monday, November 2"
        />
      </Sample>
      {Object.entries(wordMarkStates).map(([state, { is }]) => (
        <Sample key={state} label={state}>
          <WordMark is={is} />
        </Sample>
      ))}
      <Sample label="StatusGlyph: the picture alone, beside its own word">
        <span className="fr:flex fr:items-center fr:gap-2.5 fr:text-heading">
          <StatusGlyph status="done" size="large" />
          Passed
        </span>
      </Sample>
    </Samples>
  );
}

/** Samples of how far along something is. */
const PROGRESS = { some: 0.6, then: { share: 0.2, tone: "late" } } as const;

function Progress() {
  return (
    <Samples>
      <Sample
        stack
        label="ProgressBar, and with a second share after the first"
      >
        <ProgressBar share={PROGRESS.some} />
        <ProgressBar share={PROGRESS.some} then={PROGRESS.then} />
      </Sample>
    </Samples>
  );
}

function Faces() {
  return (
    <Samples>
      {Object.entries(faceStates).map(([state, { props }]) => (
        <Sample key={state} label={state}>
          <Face {...props} />
        </Sample>
      ))}
      <Sample label="a notification's kind, as a symbol">
        <Face
          name="Tess Vaughn"
          size="medium"
          tint={PEOPLE[1].tint}
          badge={<Symbol name="messages" size="badge" />}
        />
      </Sample>
      {Object.entries(faceStackStates).map(([state, stack]) => (
        <Sample key={state} label={state}>
          <FaceStack {...stack}>
            {PEOPLE.slice(0, 3).map((person) => (
              <Face
                key={person.name}
                name={person.name}
                size="small"
                tint={person.tint}
              />
            ))}
          </FaceStack>
        </Sample>
      ))}
    </Samples>
  );
}

/**
 * A file's menu, as a screen writes one: the actions done most, then the
 * rare ones, then the destructive one, red, last and confirmed. Three groups
 * at most. The row's "..." and its right click take the same
 * entries.
 */
function useFileMenu(): {
  entriesFor: (name: string) => MenuEntry[];
  /** The confirmation Delete opens. Render it once. */
  dialog: ReactNode;
} {
  const [deleting, setDeleting] = useState<string | null>(null);
  const entriesFor = (name: string): MenuEntry[] => [
    { label: "Open", icon: "expandPane", onSelect: noop },
    { label: "Download", icon: "download", onSelect: noop },
    {
      label: "Copy link",
      icon: "link",
      onSelect: () => toast({ line: "Link copied" }),
    },
    "separator",
    { label: "Rename", icon: "edit", onSelect: noop },
    {
      label: "Pin for the chapter",
      icon: "pin",
      onSelect: noop,
    },
    { label: "Permissions", icon: "permissions", onSelect: noop },
    "separator",
    {
      label: "Delete",
      icon: "delete",
      danger: true,
      onSelect: () => setDeleting(name),
    },
  ];
  const dialog = (
    <Dialog
      track="gallery-sections: Delete"
      open={deleting !== null}
      onOpenChange={(open) => {
        if (!open) setDeleting(null);
      }}
      title={`Delete ${deleting ?? "this file"}?`}
      line="It leaves Resources for everyone in Northfield."
      actions={
        <>
          <Button
            label="Cancel"
            size="small"
            onClick={() => setDeleting(null)}
          />
          <Button
            label="Delete"
            size="small"
            variant="danger"
            onClick={() => {
              setDeleting(null);
              toast({
                line: "Deleted",
                action: { label: "Undo", onAction: noop },
              });
            }}
          />
        </>
      }
    />
  );
  return { entriesFor, dialog };
}

function Rows() {
  const [open, setOpen] = useState("Devin Okafor");
  const fileMenu = useFileMenu();
  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      <Sample
        stack
        label="Row, base: a face, a title, one meta line, a trailing status. Press a row to make it the current one."
      >
        <Group>
          {PEOPLE.slice(0, 4).map((person, index) => (
            <Row
              key={person.name}
              lead={
                <Face name={person.name} size="medium" tint={person.tint} />
              }
              title={person.name}
              meta={person.meta}
              current={open === person.name}
              onOpen={() => setOpen(person.name)}
              trailing={
                <StatusSymbol
                  status={STATUS_SYMBOLS[index] ?? "done"}
                  word={index === 0 ? "Here" : undefined}
                />
              }
            />
          ))}
          <Row
            lead={<Face name={LONG_NAME} size="medium" tint={PEOPLE[4].tint} />}
            title={LONG_NAME}
            meta={LONG_META}
            onOpen={noop}
            trailing={<StatusSymbol status="absent" />}
          />
        </Group>
      </Sample>
      <Sample
        stack
        label="Row, compact, with a thing's face. Right click a row, or press its ..., for the same menu."
      >
        <Group>
          {[
            "Bylaws, amended October 2026",
            "Risk management policy",
            "Spring budget",
          ].map((name) => (
            <ContextMenu
              key={name}
              entries={fileMenu.entriesFor(name)}
              label={moreLabel(name)}
            >
              <div>
                <Row
                  size="compact"
                  lead={
                    <Face
                      name={name}
                      shape="thing"
                      size="base"
                      symbol="document"
                    />
                  }
                  title={name}
                  onOpen={noop}
                  trailing={
                    <>
                      <span className="fr:text-meta fr:text-text-muted fr:tabular-nums">
                        November 14
                      </span>
                      <MoreMenu
                        size="small"
                        label={moreLabel(name)}
                        entries={fileMenu.entriesFor(name)}
                      />
                    </>
                  }
                />
              </div>
            </ContextMenu>
          ))}
        </Group>
      </Sample>
      {fileMenu.dialog}
      <Sample stack label="Every way a row reads">
        <Group>
          {Object.entries(rowStates).map(([state, { props }]) => (
            <Row key={state} track="Gallery row" {...props} />
          ))}
        </Group>
      </Sample>
    </div>
  );
}

/** The boards' agenda (R15Meetings), for the sortable list. */
const AGENDA_SAMPLE = [
  {
    key: "a1",
    text: "Whether seniors keep their parking spots in the spring",
    meta: "Tabled from Sunday, November 29",
  },
  {
    key: "a2",
    text: "A second washer for the third floor",
    meta: "Tabled from Sunday, November 29",
  },
  { key: "a3", text: "Spring housing forms", meta: "Added by Tess Vaughn" },
  { key: "a4", text: "Quiet hours during finals", meta: "Added by you" },
];

function Sortables() {
  const [rows, setRows] = useState(AGENDA_SAMPLE);
  const [nested, setNested] = useState<string[]>([]);
  const move = (from: number, to: number) =>
    setRows((current) => {
      const next = [...current];
      const [row] = next.splice(from, 1);
      if (row) next.splice(to, 0, row);
      return next;
    });
  const sortableRows: SortableRow[] = rows.map((row, index) => ({
    key: row.key,
    label: row.text,
    title: row.text,
    meta: row.meta,
    depth: nested.includes(row.key) ? 1 : 0,
    menu: [
      {
        label: "Indent",
        icon: "indent",
        onSelect: () => setNested((keys) => [...keys, row.key]),
        disabled: index === 0 || nested.includes(row.key),
      },
      "separator",
      {
        label: "Remove",
        icon: "delete",
        danger: true,
        onSelect: () =>
          setRows((current) =>
            current.filter((entry) => entry.key !== row.key),
          ),
      },
    ],
    onIndent:
      index > 0
        ? () => {
            setNested((keys) => [...keys, row.key]);
            return `${row.text}, indented under the item above`;
          }
        : undefined,
    onOutdent: () => {
      setNested((keys) => keys.filter((key) => key !== row.key));
      return `${row.text}, moved back out a level`;
    },
  }));
  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      <Sample
        stack
        label="Movable: drag a row by its grip, or focus the grip and use the arrows; Ctrl or ⌘ with ] and [ nest it. The ... shows under the pointer, and a right click opens the same menu. Add an item is the last row."
      >
        <Sortable label="Agenda" rows={sortableRows} movable onMove={move}>
          <AddLine
            label="Add an agenda item"
            placeholder="Add an item"
            gripSpace
            onAdd={(text) => {
              const clean = text.trim();
              if (!clean) return false;
              setRows((current) => [
                ...current,
                {
                  key: `n${current.length}-${clean}`,
                  text: clean,
                  meta: "Added by you",
                },
              ]);
              return true;
            }}
          />
        </Sortable>
      </Sample>
      <Sample
        stack
        label="Read only, as a member sees it: no grips, no menu, no add line."
      >
        <Sortable
          label="Agenda"
          rows={AGENDA_SAMPLE.map((row, index) => ({
            key: row.key,
            label: row.text,
            title: row.text,
            meta: row.meta,
            lead: (
              <span
                aria-hidden="true"
                className="fr:min-w-5 fr:text-body fr:tabular-nums fr:text-text-muted"
              >
                {index + 1}.
              </span>
            ),
          }))}
          movable={false}
          onMove={noop}
        />
      </Sample>
      <Sample
        stack
        label="Waiting: the grips and the add line show but wait while a write is out."
      >
        <Sortable
          label="Agenda"
          rows={sortableRows.slice(0, 2)}
          movable
          waiting
          onMove={noop}
        >
          <AddLine
            label="Add an agenda item"
            placeholder="Add an item"
            gripSpace
            disabled
            onAdd={() => false}
          />
        </Sortable>
      </Sample>
    </div>
  );
}

function SectionHeaders() {
  const [folded, setFolded] = useState(false);
  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      {Object.entries(sectionHeaderStates).map(
        ([state, { props, action, add }]) => (
          <Sample key={state} stack label={state}>
            <SectionHeader
              {...props}
              add={
                add && (
                  <AddButton
                    label={add}
                    adds={[
                      {
                        icon: "upload",
                        label: add,
                        track: "gallery: add",
                        onSelect: () => {},
                      },
                    ]}
                  />
                )
              }
              action={
                action && <LinkButton label={action} track="gallery: action" />
              }
            />
          </Sample>
        ),
      )}
      {Object.entries(unreadStates).map(([state, { props }]) => (
        <Sample key={state} label={`unread: ${state}`}>
          <UnreadCount {...props} />
        </Sample>
      ))}
      <Sample label="something unread">
        <UnreadDot />
      </Sample>
      <Sample stack label="a title, a count, one action">
        <SectionHeader
          title="People"
          count="4 people · 1 done · 2 waiting on you"
          action={<LinkButton label="Add people" />}
        />
      </Sample>
      <Sample stack label="folding: press the title">
        <SectionHeader
          title="Pinned"
          count={3}
          folded={folded}
          onFoldedChange={setFolded}
        />
        {folded ? null : (
          <Group>
            <Row size="compact" title="Bylaws, amended October 2026" />
            <Row size="compact" title="Risk management policy" />
            <Row size="compact" title="Spring budget" />
          </Group>
        )}
      </Sample>
    </div>
  );
}

function Switches() {
  const [view, setView] = useState<"schedule" | "month" | "tasks">("month");
  const [whose, setWhose] = useState<"mine" | "chapter">("mine");
  const [tab, setTab] = useState<"about" | "points" | "hours">("points");
  const [proof, setProof] = useState<"none" | "photo" | "link">("none");
  const [here, setHere] = useState<"here" | "late" | "excused" | null>(null);
  const [which, setWhich] = useState<"this" | "upcoming">("this");
  const [density, setDensity] = useState<ShapeSetName>("balanced");
  const [answer, setAnswer] = useState<"yes" | "no">("yes");
  const answers = [
    { answer: "yes", label: "Yes", picked: answer === "yes" },
    { answer: "no", label: "No", picked: answer === "no" },
  ] as const;
  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      <Samples>
        <Sample label="View switch: a page's views, in the header only">
          <ViewSwitch
            label="Calendar views"
            value={view}
            onChange={setView}
            views={[
              { value: "schedule", label: "Schedule" },
              { value: "month", label: "Month" },
              { value: "tasks", label: "Tasks" },
            ]}
          />
        </Sample>
        <Sample label="View switch, small, with counts">
          <ViewSwitch
            label="Whose"
            size="small"
            value={whose}
            onChange={setWhose}
            views={[
              { value: "mine", label: "Mine", count: 3 },
              { value: "chapter", label: "All", count: 41 },
            ]}
          />
        </Sample>
        <Sample label="Choice: a few answers that stay in view">
          <Choice
            label="Proof"
            value={proof}
            onChange={setProof}
            options={[
              { value: "none", label: "None" },
              { value: "photo", label: "Photo" },
              { value: "link", label: "Link" },
            ]}
          />
        </Sample>
        <Sample label="AnswerPills: a secret answer, in a row and on a page's stage">
          <AnswerPills
            label="Your vote"
            track="Gallery: answer"
            options={answers}
            onPick={setAnswer}
          />
          <AnswerPills
            size="stage"
            label="Your vote, large"
            track="Gallery: answer"
            options={answers}
            onPick={setAnswer}
          />
        </Sample>
        <Sample label="Choice, nothing answered yet, each answer in its own tint">
          <Choice
            label="Attendance for Dean Whitaker"
            value={here}
            onChange={setHere}
            options={[
              { value: "here", label: "Here", tone: "ok" },
              { value: "late", label: "Late", tone: "warn" },
              { value: "excused", label: "Excused" },
            ]}
          />
        </Sample>
      </Samples>
      <Sample
        stack
        label="Radio rows: one of a few, each with its line; the arrows move and pick"
      >
        <RadioGroup
          label="Change which events?"
          value={which}
          onChange={setWhich}
        >
          <RadioRow
            value="this"
            title="This event"
            meta="Thursday, December 10"
          />
          <RadioRow
            value="upcoming"
            title="All upcoming events"
            meta="Events already past stay as they were"
          />
        </RadioGroup>
      </Sample>
      <Sample
        stack
        label="Pictures: one of a few, each drawn with its name under it"
      >
        <RadioGroup
          label="Density"
          value={density}
          onChange={setDensity}
          pictures
        >
          {Object.entries(densityPictureStates).map(([state, sample]) => (
            <RadioPicture
              key={state}
              value={sample.density}
              title={state}
              picture={<DensityPicture {...sample} />}
            />
          ))}
        </RadioGroup>
      </Sample>
      <Sample stack label="Tabs: sections inside one page, across the body">
        <Tabs
          label="Maya Kim"
          value={tab}
          onChange={setTab}
          tabs={[
            {
              value: "about",
              label: "About",
              content: <EmptyLine line="Sophomore from Rochester." />,
            },
            {
              value: "points",
              label: "Points",
              content: (
                <Group>
                  <Row
                    size="compact"
                    title="Chapter meeting"
                    trailing={
                      <span className="fr:text-label fr:font-semibold fr:tabular-nums">
                        10
                      </span>
                    }
                  />
                  <Row
                    size="compact"
                    title="House cleanup"
                    trailing={
                      <span className="fr:text-label fr:font-semibold fr:tabular-nums">
                        5
                      </span>
                    }
                  />
                </Group>
              ),
            },
            {
              value: "hours",
              label: "Hours",
              content: <EmptyLine line="No service logged yet." />,
            },
          ]}
        />
      </Sample>
      <Sample stack label="Tabs: inside one card, as wide as their words">
        <Tabs
          stretch={false}
          label="Who voted"
          value={answer}
          onChange={setAnswer}
          tabs={[
            {
              value: "yes",
              label: "Yes 2",
              content: <EmptyLine line="Tess Vaughn, Jordan Ellis" />,
            },
            {
              value: "no",
              label: "No 1",
              content: <EmptyLine line="Maya Kim" />,
            },
          ]}
        />
      </Sample>
    </div>
  );
}

function Menus() {
  const [sort, setSort] = useState("name");
  const fileMenu = useFileMenu();
  const sortEntries: MenuEntry[] = [
    {
      label: "Name",
      icon: "people",
      checked: sort === "name",
      onSelect: () => setSort("name"),
    },
    {
      label: "Newest first",
      icon: "calendar",
      checked: sort === "new",
      onSelect: () => setSort("new"),
    },
    "separator",
    {
      label: "Open in Google Drive",
      icon: "folder",
      opens: true,
      onSelect: noop,
    },
    {
      label: "Copy link",
      icon: "link",
      detail: "Anyone in Northfield can open it",
      onSelect: noop,
    },
    {
      label: "Move",
      icon: "folder",
      disabled: true,
      onSelect: noop,
    },
  ];
  return (
    <Samples>
      <Sample label="Every way a menu's row reads, its line and its heading">
        <div
          className={floatPanelClass("fr:w-popover", { holds: "rows" })}
          aria-hidden="true"
        >
          <MenuHeading>Heading</MenuHeading>
          {Object.entries(menuRowStates).map(([state, { props }]) => (
            <div key={state} className={menuRowClass(props)}>
              <MenuRowBody {...props} />
            </div>
          ))}
          {Object.entries(optionStates).map(([state, { props }]) => (
            <div key={state} className={menuRowClass(props)}>
              <OptionBody {...props} />
            </div>
          ))}
          <MenuLine />
          <div className={menuRowClass({ picked: true })}>
            <MenuRowBody icon="people" label="Ticked in a list" checked />
          </div>
        </div>
      </Sample>
      {Object.entries(suggestListStates).map(([state, listed]) => (
        <Sample key={state} label={`SuggestList, as you type: ${state}`}>
          <div className="fr:relative fr:mb-photo-alone fr:w-popover">
            <SuggestList
              {...listed}
              id={`suggest-${listed.rows[0]?.key}`}
              lit={0}
              onPick={noop}
              below
            />
          </div>
        </Sample>
      ))}
      <Sample label="EmojiGrid: the emoji picker's lines, tones and sections">
        <div className="fr:w-popover fr:bg-float">
          <EmojiSectionName>Smileys & emotion</EmojiSectionName>
          <div role="listbox" aria-label="Emoji">
            {Object.entries(emojiLineStates).map(([state, emojis], index) => (
              <EmojiLine
                key={state}
                emojis={emojis}
                columns={EMOJI_COLUMNS}
                nameOf={(emoji) => emoji}
                lit={index === 0 ? index : null}
                idOf={(column) => `sample-emoji-${index}-${column}`}
                onPoint={noop}
                onPick={noop}
              />
            ))}
          </div>
          {Object.entries(skinToneStates).map(([state, { tone, open }]) => (
            <div key={state}>
              <SkinToneButton tone={tone} open={open} onPress={noop} />
              {open ? <SkinTones tone={tone} onPick={noop} /> : null}
            </div>
          ))}
          <EmojiInHand
            emoji={emojiLineStates["a whole line"]?.[0]}
            name="grinning face"
          />
          {Object.entries(emojiSectionsStates).map(([state, { at }]) => (
            <EmojiSections
              key={state}
              sections={EMOJI_SECTIONS}
              at={at}
              onJump={noop}
            />
          ))}
          <NoEmoji />
        </div>
      </Sample>
      {Object.entries(gifGridStates).map(([state, { starred, ...grid }]) => (
        <Sample key={state} label={`GifGrid: ${state}`}>
          <div className="fr:w-popover fr:px-3">
            <GifGrid
              {...grid}
              autoplay
              isStarred={(id) => starred.includes(id)}
              onStar={noop}
              onPick={noop}
            />
          </div>
        </Sample>
      ))}
      <Sample label="GifGrid: while they load">
        <div className="fr:w-popover fr:px-3">
          <GifPlaces />
        </div>
      </Sample>
      <Sample label="MoreMenu: the ... of a row or a header. Most used first, three groups at most, Delete red, last and confirmed.">
        <MoreMenu
          label={moreLabel("Spring budget")}
          entries={fileMenu.entriesFor("Spring budget")}
        />
        {fileMenu.dialog}
      </Sample>
      <Sample label="Menu under a worded button: a checked row, a second line, a row that opens elsewhere, a row that can't be done now">
        <Menu
          label="Sort and more"
          entries={sortEntries}
          align="start"
          trigger={<Button label="Sorted by name" size="small" />}
        />
      </Sample>
      <Sample label="ContextMenu: right click the row for the same list">
        <ContextMenu
          entries={fileMenu.entriesFor("Spring budget")}
          label={moreLabel("Spring budget")}
        >
          <div className="fr:w-popover">
            <Group>
              <Row
                size="compact"
                lead={
                  <Face name="Spring budget" shape="thing" symbol="document" />
                }
                title="Spring budget"
                onOpen={noop}
              />
            </Group>
          </div>
        </ContextMenu>
      </Sample>
    </Samples>
  );
}

function Viewers() {
  const [open, setOpen] = useState(false);
  return (
    <Samples>
      <Sample label="Viewer: one thing opened large over the whole window. Escape, the close or a press anywhere off it closes it; photos open in PhotoViewer, built on it.">
        <Button
          label="Open a viewer"
          size="small"
          onClick={() => setOpen(true)}
        />
        <Viewer open={open} onClose={() => setOpen(false)} label="A photo">
          <div className="fr:flex fr:shrink-0 fr:justify-end fr:pt-3.5 fr:pr-3.5">
            <ViewerClose asChild>
              <IconButton symbol="close" label="Close" />
            </ViewerClose>
          </div>
          <div className="fr:flex fr:min-h-0 fr:flex-1 fr:items-center fr:justify-center fr:text-label fr:text-text-muted">
            The screen draws what is open here.
          </div>
        </Viewer>
      </Sample>
    </Samples>
  );
}

function Dialogs() {
  const [ask, setAsk] = useState(false);
  const [remove, setRemove] = useState(false);
  const [member, setMember] = useState(false);
  return (
    <Samples>
      <Sample label="a short question">
        <Button
          label="Change which events?"
          size="small"
          onClick={() => setAsk(true)}
        />
        <Dialog
          open={ask}
          onOpenChange={setAsk}
          title="Change which events?"
          line="Chapter repeats every Sunday."
          actions={
            <>
              <Button
                label="Cancel"
                size="small"
                onClick={() => setAsk(false)}
              />
              <Button
                label="Save"
                size="small"
                variant="main"
                onClick={() => setAsk(false)}
              />
            </>
          }
        />
      </Sample>
      <Sample label="confirming something that destroys">
        <Button
          label="Delete this message?"
          size="small"
          onClick={() => setRemove(true)}
        />
        <Dialog
          open={remove}
          onOpenChange={setRemove}
          title="Delete this message?"
          line="It disappears for everyone in # cabinet."
          actions={
            <>
              <Button
                label="Cancel"
                size="small"
                onClick={() => setRemove(false)}
              />
              <Button
                label="Delete"
                size="small"
                variant="danger"
                onClick={() => {
                  setRemove(false);
                  toast({
                    line: "Deleted",
                    action: { label: "Undo", onAction: noop },
                  });
                }}
              />
            </>
          }
        />
      </Sample>
      <Sample label="a title long enough to wrap">
        <Button
          label="Remove Sam Example?"
          size="small"
          onClick={() => setMember(true)}
        />
        <Dialog
          open={member}
          onOpenChange={setMember}
          title="Remove Sam Example from Test Chapter?"
          line="They lose their roles and their place in every channel."
          actions={
            <>
              <Button
                label="Keep them"
                size="small"
                onClick={() => setMember(false)}
              />
              <Button
                label="Remove"
                size="small"
                variant="danger"
                onClick={() => setMember(false)}
              />
            </>
          }
        />
      </Sample>
    </Samples>
  );
}

function Popovers() {
  return (
    <Samples>
      <Sample label="Popover: a small panel under its button">
        <Popover
          label="Repeats"
          trigger={<Button label="Every week on Sunday" size="small" />}
        >
          <div className="fr:flex fr:flex-wrap fr:gap-2">
            {[
              "Sunday",
              "Monday",
              "Tuesday",
              "Wednesday",
              "Thursday",
              "Friday",
              "Saturday",
            ].map((day) => (
              <Chip
                label={day}
                key={day}
                tone={day === "Sunday" ? "on" : undefined}
              />
            ))}
          </div>
        </Popover>
      </Sample>
      <Sample label="Filter button: off, and with two filters on">
        <FilterButton>
          <p className="fr:m-0 fr:text-label fr:text-text-muted">
            {"The page's filters go here."}
          </p>
        </FilterButton>
        <FilterButton count={2}>
          <div className="fr:flex fr:flex-wrap fr:gap-2">
            <Chip
              label="Required"
              onRemove={noop}
              removeLabel="Remove Required"
            />
            <Chip
              label="Brotherhood"
              onRemove={noop}
              removeLabel="Remove Brotherhood"
            />
          </div>
        </FilterButton>
      </Sample>
      <Sample
        stack
        label="Filters: the Filter button's rows, and the chips under the header while two are on"
      >
        <GalleryFilters />
      </Sample>
    </Samples>
  );
}

function GalleryFilters() {
  const [owner, setOwner] = useState<string | null>("ravi");
  const [type, setType] = useState<string | null>("required");
  const filters = [
    anyFilterRow({
      key: "owner",
      label: "Owner",
      anyLabel: "Anyone",
      options: [
        { value: "you", label: "You" },
        { value: "ravi", label: "Ravi Shah" },
      ],
      value: owner,
      onChange: setOwner,
    }),
    anyFilterRow({
      key: "type",
      label: "Type",
      anyLabel: "Any type",
      options: [
        { value: "required", label: "Required" },
        { value: "brotherhood", label: "Brotherhood" },
      ],
      value: type,
      onChange: setType,
    }),
  ];
  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      <FilterButton count={filtersOn(filters).length}>
        <FilterRowsBody filters={filters} />
      </FilterButton>
      <ActiveFilterChips filters={filters} />
    </div>
  );
}

function States() {
  const [retrying, setRetrying] = useState(false);
  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      {Object.entries(emptyPlaceStates).map(([state, { props }]) => (
        <Sample key={state} stack label={state}>
          <Group>
            <EmptyPlace {...props} />
          </Group>
        </Sample>
      ))}
      <Sample stack label="a line, with the first action">
        <Group>
          <EmptyLine
            line="No tasks yet."
            action={<LinkButton label="Give a task" />}
          />
        </Group>
      </Sample>
      {Object.entries(emptyLineStates).map(([state, { props }]) => (
        <Sample key={state} stack label={`a line: ${state}`}>
          <Group>
            <EmptyLine {...props} />
          </Group>
        </Sample>
      ))}
      {Object.entries(errorCardStates).map(([state, { props }]) => (
        <Sample key={state} stack label={state}>
          <ErrorCard {...props} />
        </Sample>
      ))}
      <Sample stack label="its retry dims in place: press it">
        <ErrorCard
          title="The directory didn't load"
          error={NO_ANSWER}
          retrying={retrying}
          onRetry={() => {
            setRetrying(true);
            window.setTimeout(() => setRetrying(false), 1600);
          }}
        />
      </Sample>
      <Sample stack label="rows that are loading">
        <Skeleton label="Loading the directory">
          <Group>
            {Object.entries(skeletonRowStates).map(([state, { props }]) => (
              <SkeletonRow key={state} {...props} />
            ))}
            <SkeletonRow lead="thing" size="compact" width="long" />
          </Group>
        </Skeleton>
      </Sample>
      <Sample stack label="and what else can be">
        <Skeleton
          label="Loading a page"
          className="fr:flex fr:flex-col fr:gap-2.5"
        >
          {Object.entries(skeletonHeadingStates).map(([state, { props }]) => (
            <SkeletonHeading key={state} {...props} />
          ))}
          {Object.entries(skeletonLineStates).map(([state, { props }]) => (
            <SkeletonLine key={state} {...props} />
          ))}
          {Object.entries(skeletonWordsStates).map(([state, { props }]) => (
            <SkeletonWords key={state} {...props} />
          ))}
          <div className="fr:flex fr:items-center fr:gap-2.5">
            {Object.entries(skeletonFaceStates).map(([state, { props }]) => (
              <SkeletonFace key={state} {...props} />
            ))}
          </div>
          {Object.entries(skeletonControlStates).map(([state, { props }]) => (
            <SkeletonControl key={state} {...props} />
          ))}
          {Object.entries(skeletonTicketStates).map(([state, { props }]) => (
            <SkeletonTicket key={state} {...props} />
          ))}
          <SkeletonTasks />
          <SkeletonClassCards />
        </Skeleton>
      </Sample>
    </div>
  );
}

function Toasts() {
  return (
    <Samples>
      <Sample label="a line">
        <Button
          label="Copy link"
          size="small"
          onClick={() => toast({ line: "Link copied" })}
        />
      </Sample>
      <Sample label="a line with Undo">
        <Button
          label="Move"
          size="small"
          onClick={() =>
            toast({
              line: "Moved Spring budget to Finance",
              action: {
                label: "Undo",
                onAction: () => toast({ line: "Moved back" }),
              },
            })
          }
        />
      </Sample>
      <Sample label="an error that can be tried again">
        <Button
          label="Forward"
          size="small"
          onClick={() =>
            errorToast({
              line: "Couldn't forward. You're offline.",
              retry: () => toast({ line: "Forwarded" }),
            })
          }
        />
      </Sample>
      <Sample label="an error that can't">
        <Button
          label="Forward a deleted message"
          size="small"
          onClick={() =>
            errorToast({
              line: "Couldn't forward. That message was deleted.",
            })
          }
        />
      </Sample>
    </Samples>
  );
}

function UnsavedGuard() {
  const [major, setMajor] = useState<"cs" | "econ">("cs");
  const [restored, setRestored] = useState(true);
  const changed = major !== "cs";
  const guard = useUnsavedGuard({
    changed,
    line: "You changed your major and have not saved it.",
  });
  return (
    <Samples>
      <Sample label="Change the answer, then press Cancel: it asks first. With nothing changed, Cancel just leaves.">
        <Choice
          label="Major"
          size="base"
          value={major}
          onChange={setMajor}
          options={[
            { value: "cs", label: "Computer Science" },
            { value: "econ", label: "Economics" },
          ]}
        />
        <Button
          label="Cancel"
          size="small"
          onClick={() =>
            guard.attempt(() => {
              setMajor("cs");
              toast({
                line: changed ? "Changes discarded" : "Closed, nothing to lose",
              });
            })
          }
        />
        <Button
          label="Save"
          size="small"
          variant="main"
          unmet={changed ? null : "Nothing has changed"}
          onClick={() => setMajor("cs")}
        />
        {guard.dialog}
      </Sample>
      <Sample label="the mark on a form that opened with a kept draft">
        {restored ? (
          <DraftRestored onDiscard={() => setRestored(false)} />
        ) : (
          <LinkButton
            label="Show the mark again"
            onClick={() => setRestored(true)}
          />
        )}
      </Sample>
    </Samples>
  );
}

function Headers() {
  const [view, setView] = useState<"schedule" | "month" | "tasks">("month");
  const more: MenuEntry[] = [
    {
      label: "Subscribe in another calendar",
      icon: "calendar",
      onSelect: noop,
    },
    { label: "Event types", icon: "edit", onSelect: noop },
  ];
  const frameClass =
    "fr:overflow-hidden fr:rounded-group fr:border fr:border-line fr:bg-pane";
  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      <Sample
        stack
        label="PaneHeader: title, view switch, Filter, main action, More, close. Narrow the pane (Beside chat) and Filter folds to its symbol."
      >
        <div className={frameClass}>
          <PaneHeader
            title="Calendar"
            views={
              <ViewSwitch
                label="Calendar views"
                value={view}
                onChange={setView}
                views={[
                  { value: "schedule", label: "Schedule" },
                  { value: "month", label: "Month" },
                  { value: "tasks", label: "Tasks" },
                ]}
              />
            }
            filter={
              <FilterButton count={1}>
                <Chip
                  label="Required"
                  onRemove={noop}
                  removeLabel="Remove Required"
                />
              </FilterButton>
            }
            action={<NewButton thing="event" />}
            more={more}
            onClose={noop}
          />
        </div>
      </Sample>
      <Sample
        stack
        label="PaneHeader for a page under another: the crumb goes back, the page's name is the body's first line"
      >
        <div className={frameClass}>
          <PaneHeader
            title="Wash the kitchen rags"
            back={{ to: "Calendar", onBack: noop }}
            action={<Button label="Edit" />}
            more={more}
            onClose={noop}
          />
        </div>
      </Sample>
      <Sample stack label="PaneHeader, compact: over a file or a thread">
        <div className={frameClass}>
          <PaneHeader
            compact
            title="Bylaws, amended October 2026"
            more={more}
            onClose={noop}
          />
        </div>
      </Sample>
    </div>
  );
}

function Surfaces() {
  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      <Sample
        stack
        label="Glass: chrome only. The sidebar beside this pane is Glass over the Wash; inside a solid pane it has nothing to show through. A menu, a popover and a dialog are solid."
      >
        <Glass className="fr:flex fr:h-nav-row fr:items-center fr:gap-3 fr:rounded-control fr:px-3 fr:text-body fr:font-semibold fr:text-text-muted">
          <Symbol name="calendar" size="regular" />
          Calendar
        </Glass>
      </Sample>
      <Samples>
        <Sample label="pane: anything read">
          <div className="fr:grid fr:size-16 fr:place-items-center fr:rounded-group fr:border fr:border-line fr:bg-pane fr:text-meta fr:text-text-muted">
            pane
          </div>
        </Sample>
        <Sample label="raised: a group, a dialog">
          <div className="fr:grid fr:size-16 fr:place-items-center fr:rounded-group fr:border fr:border-line fr:bg-raised fr:text-meta fr:text-text-muted">
            raised
          </div>
        </Sample>
        <Sample label="held: selected">
          <div className="fr:grid fr:size-16 fr:place-items-center fr:rounded-group fr:border fr:border-line fr:bg-held fr:text-meta fr:text-text-muted">
            held
          </div>
        </Sample>
        <Sample label="float: a menu, a popover">
          <div className="fr:grid fr:size-16 fr:place-items-center fr:rounded-group fr:border fr:border-line-strong fr:bg-float fr:text-meta fr:text-text-muted fr:shadow-float">
            float
          </div>
        </Sample>
      </Samples>
    </div>
  );
}

/** One figure, to one place: "7.4". */
const oneDecimal = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

function Contrast() {
  // A glass pair is measured over six backdrops; the table shows the worst.
  const worst = new Map<
    string,
    { what: string; text: string; on: string; ratio: number }
  >();
  for (const pair of CONTRAST_PAIRS) {
    const on = pair.on;
    const key = `${pair.what}|${pair.textToken}|${on}`;
    const ratio = pairRatio(pair);
    const seen = worst.get(key);
    if (!seen || ratio < seen.ratio) {
      worst.set(key, { what: pair.what, text: pair.textToken, on, ratio });
    }
  }
  return (
    <Sample
      stack
      label={`Measured by frapp/gallery/contrast.spec.ts, which fails under 4.5. Not measured: ${Object.entries(
        CONTRAST_EXEMPT,
      )
        .map(([name, why]) => `${name} (${why})`)
        .join(" ")}`}
    >
      <Group>
        {[...worst.values()].map((row) => (
          <Row
            key={`${row.what}|${row.text}|${row.on}`}
            size="compact"
            title={row.what}
            meta={`${row.text} on ${row.on}`}
            trailing={
              <span className="fr:text-label fr:font-semibold fr:tabular-nums">
                {oneDecimal.format(Math.floor(row.ratio * 10) / 10)} to 1
              </span>
            }
          />
        ))}
      </Group>
    </Sample>
  );
}

function Checkboxes() {
  const [ticked, setTicked] = useState(true);
  const [answer, setAnswer] = useState("Yes");
  return (
    <Samples>
      {Object.entries(checkboxStates).map(([state, box]) => (
        <Sample key={state} label={state}>
          <Checkbox {...box} onCheckedChange={noop}>
            Required by your chapter
          </Checkbox>
        </Sample>
      ))}
      <Sample label="to press">
        <Checkbox checked={ticked} onCheckedChange={setTicked}>
          Remind me the day before
        </Checkbox>
      </Sample>
      <Sample label="one of a few">
        <div role="radiogroup" aria-label="Going">
          {["Yes", "No"].map((words) => (
            <Radio
              key={words}
              track="Gallery radio"
              name="gallery-going"
              checked={answer === words}
              onPick={() => setAnswer(words)}
            >
              {words}
            </Radio>
          ))}
        </div>
      </Sample>
    </Samples>
  );
}

function OnOffSwitches() {
  const [pinned, setPinned] = useState(true);
  const [quiet, setQuiet] = useState(false);
  return (
    <Samples>
      <Sample label="Switch, on: the chapter's colour">
        <Switch
          label="Pinned to the top of your list"
          checked={pinned}
          onCheckedChange={setPinned}
        />
      </Sample>
      <Sample label="Switch, off">
        <Switch
          label="Quiet hours"
          checked={quiet}
          onCheckedChange={setQuiet}
        />
      </Sample>
      <Sample label="Switch that can't be changed right now">
        <Switch
          label="Pinned to the top of your list"
          checked
          disabled
          onCheckedChange={noop}
        />
      </Sample>
      <Sample label="Switch the viewer's role can't change: a fact with a lock">
        <Switch
          label="Chapter analytics"
          checked
          locked="Locked for your role"
          onCheckedChange={noop}
        />
      </Sample>
      {Object.entries(lockedStates).map(([state, { props }]) => (
        <Sample key={state} label={`A value they can't change, ${state}`}>
          <LockedValue {...props} />
        </Sample>
      ))}
      <Sample label="View only, for a part of a page">
        <ViewOnly why="Locked for your role" />
      </Sample>
    </Samples>
  );
}

function LetPeopleFindMe() {
  return (
    <Samples>
      {Object.entries(findableStates).map(([state, findable]) => (
        <Sample key={state} label={state}>
          <FindableSection {...findable} />
        </Sample>
      ))}
    </Samples>
  );
}

const ASKER = "Kai Reyes";

function Requests() {
  const [declining, setDeclining] = useState(false);
  const close = () => setDeclining(false);
  const asked: ComponentProps<typeof DeclineDialog> = {
    open: declining,
    title: BETWEEN_WORDS.declineRequest(ASKER),
    line: BETWEEN_WORDS.declineLine(ASKER),
    commit: BETWEEN_WORDS.decline,
    pending: false,
    confirm: close,
    close,
    rows: [
      {
        label: BETWEEN_WORDS.blockSender(ASKER),
        track: "Decline: block",
        icon: "block",
        onPress: close,
      },
      {
        label: BETWEEN_WORDS.report,
        track: "Decline: report",
        icon: "report",
        onPress: close,
      },
    ],
  };
  const answers = (unmet: string | null, pending = false) => ({
    accept: {
      label: BETWEEN_WORDS.accept,
      spoken: BETWEEN_WORDS.aboutRequest(BETWEEN_WORDS.accept, ASKER),
      pending,
      unmet,
      press: noop,
    },
    decline: {
      label: BETWEEN_WORDS.decline,
      spoken: BETWEEN_WORDS.aboutRequest(BETWEEN_WORDS.decline, ASKER),
      disabled: pending,
      unmet: null,
      press: () => setDeclining(true),
    },
  });
  return (
    <Samples>
      <Sample label="over Messages, while any waits">
        <RequestsRow
          row={{
            title: BETWEEN_WORDS.requests,
            count: "2",
            spoken: BETWEEN_WORDS.requestsCounted("2"),
            faces: PEOPLE.slice(0, 2).map(({ name, tint }) => ({
              id: name,
              name,
              face: { src: null, tint },
            })),
          }}
          onOpen={noop}
        />
      </Sample>
      <Sample label="under one they were sent, in the message box's place">
        <RequestAnswer {...answers(null)} />
      </Sample>
      <Sample label="while Accept is on its way">
        <RequestAnswer {...answers(null, true)} />
      </Sample>
      <Sample label="for someone Frapp stopped">
        <RequestAnswer {...answers(BETWEEN_WORDS.stoppedShort)} />
      </Sample>
      <Sample label="under one they sent">
        <ComposerClosed line={BETWEEN_WORDS.requestSent(ASKER)} />
      </Sample>
      <DeclineDialog {...asked} />
    </Samples>
  );
}

export const GALLERY_SECTIONS: readonly GallerySection[] = [
  { name: "Window, Pane, Glass and Wash", body: <Surfaces /> },
  { name: "Header actions", body: <Headers /> },
  { name: "Button, New button and the greyed main action", body: <Buttons /> },
  { name: "IconButton", body: <IconButtons /> },
  { name: "Row and Group", body: <Rows /> },
  { name: "Section header", body: <SectionHeaders /> },
  { name: "Sortable and Add line", body: <Sortables /> },
  { name: "View switch, Tabs, Choice and radio rows", body: <Switches /> },
  { name: "Menu", body: <Menus /> },
  { name: "Dialog", body: <Dialogs /> },
  { name: "Viewer", body: <Viewers /> },
  { name: "Popover and Filter button", body: <Popovers /> },
  { name: "Checkbox and Radio", body: <Checkboxes /> },
  { name: "Switch", body: <OnOffSwitches /> },
  { name: "Chip", body: <Chips /> },
  { name: "Emoji", body: <Emojis /> },
  { name: "Cards in a chat", body: <MessageCards /> },
  { name: "In a message", body: <MessageParts /> },
  { name: "Who sent it, and what it says", body: <SentMessages /> },
  { name: "Round a message", body: <MessageLines /> },
  { name: "A channel's facts, and a role's color", body: <ChannelFacts /> },
  { name: "Small marks", body: <Marks /> },
  { name: "Frapp Intelligence", body: <Intelligence /> },
  { name: "Before the app", body: <Start /> },
  { name: "Photos", body: <Photos /> },
  { name: "In the message box", body: <MessageBoxParts /> },
  { name: "A request between chapters", body: <Requests /> },
  { name: "A group between chapters", body: <GroupsBetweenChapters /> },
  { name: "Let people find me", body: <LetPeopleFindMe /> },
  { name: "Ticket", body: <Tickets /> },
  { name: "Task card", body: <TaskCards /> },
  { name: "A code to scan", body: <Codes /> },
  { name: "Meeting, class and file", body: <ResourceCards /> },
  { name: "Event ticket", body: <EventTickets /> },
  { name: "Minutes", body: <MinutesParts /> },
  { name: "Opened task", body: <OpenedTasks /> },
  { name: "Prospect and rating", body: <Prospects /> },
  { name: "Ballot", body: <Ballots /> },
  { name: "Notes and history", body: <NotesAndHistory /> },
  { name: "Chip on a card", body: <PaperChips /> },
  { name: "Wall", body: <Walls /> },
  { name: "Name card", body: <NameCards /> },
  { name: "Plate", body: <Plates /> },
  { name: "Tally", body: <Tallies /> },
  { name: "Quest board", body: <QuestBoards /> },
  { name: "Figures and people", body: <FiguresAndPeople /> },
  { name: "Fact row", body: <FactRows /> },
  { name: "Status symbol", body: <StatusSymbols /> },
  { name: "Progress", body: <Progress /> },
  { name: "Face", body: <Faces /> },
  { name: "Empty places, Error cards and Skeletons", body: <States /> },
  { name: "Toast", body: <Toasts /> },
  { name: "Unsaved-changes guard", body: <UnsavedGuard /> },
  { name: "Contrast", body: <Contrast /> },
];

function RecapSample({ lines, foot, ...card }: RecapState) {
  return (
    <Recap {...card}>
      {lines.map((line) => (
        <RecapLine key={line.says} {...line} small={card.small} />
      ))}
      {foot ? <RecapFoot {...foot} small={card.small} /> : null}
    </Recap>
  );
}
