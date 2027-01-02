import { LinkCard } from "@repo/ui/phone/link-card";
import {
  FilesFailed,
  MessageFile,
  MessageGif,
  MessagePhoto,
} from "@repo/ui/phone/message-files";
import {
  ReactionAdd,
  ReactionChip,
  ReactionRow,
  ReactionTotal,
} from "@repo/ui/phone/reaction-chip";
import { ReplyBubble, ReplyLine } from "@repo/ui/phone/reply-quote";
import { linkCardStates } from "@repo/ui/states/link-card";
import {
  messageFileStates,
  messageGifStates,
  messagePhotoStates,
  messageUploadStates,
} from "@repo/ui/states/message-files";
import { reactionChipStates } from "@repo/ui/states/reaction-chip";
import { DayFloat, DayLine, NewLine } from "@repo/ui/phone/day-line";
import { dayLineStates } from "@repo/ui/states/day-line";
import { Bubble } from "@repo/ui/phone/bubble";
import { ConversationSkeleton } from "@repo/ui/phone/conversation-skeleton";
import { MessageFrame, MessageLead } from "@repo/ui/phone/message-frame";
import { NoteBar } from "@repo/ui/phone/note-bar";
import { FoldLine } from "@repo/ui/phone/fold-line";
import {
  Recap,
  RecapFoot,
  RecapLine,
  RecapLoading,
} from "@repo/ui/phone/recap";
import { Byline, LeadName } from "@repo/ui/phone/byline";
import { ChannelFact } from "@repo/ui/phone/channel-fact";
import { SuggestList } from "@repo/ui/phone/suggest-list";
import {
  MessageCode,
  MessageEmphasis,
  MessageLink,
  MessageMarks,
  MessageMention,
  MessageTitle,
  MessageWords,
} from "@repo/ui/phone/message-words";
import { RecordPill } from "@repo/ui/phone/record-pill";
import { RoleDot } from "@repo/ui/phone/role-dot";
import { SenderFace } from "@repo/ui/phone/sender-face";
import { bubbleStates } from "@repo/ui/states/bubble";
import { conversationSkeletonStates } from "@repo/ui/states/conversation-skeleton";
import { messageFrameStates } from "@repo/ui/states/message-frame";
import { noteBarStates } from "@repo/ui/states/note-bar";
import { foldLineStates } from "@repo/ui/states/fold-line";
import { recapStates, type RecapState } from "@repo/ui/states/recap";
import { ComposerRefusal } from "../chat/composer-box";
import { DeclineDialog, RequestAnswers } from "../chat/request-screen";
import { RequestsRow } from "../chat/requests-screen";
import { systemAvatar } from "../chat/system-avatar";
import { FindableSection } from "../settings/findable-section";
import { findableStates } from "@repo/hooks/findable-states";
import { NoticeStrip } from "@repo/ui/phone/notice-strip";
import { ConversationRow } from "@repo/ui/phone/conversation-row";
import { conversationRowStates } from "@repo/ui/states/conversation-row";
import { ThreadRow } from "@repo/ui/phone/thread-row";
import { threadRowStates } from "@repo/ui/states/thread-row";
import { FoundMessage } from "@repo/ui/phone/found-message";
import { foundMessageStates } from "@repo/ui/states/found-message";
import { LitWords } from "@repo/ui/phone/lit";
import { litStates } from "@repo/ui/states/lit";
import { noticeStripStates } from "@repo/ui/states/notice-strip";
import { Notification } from "@repo/ui/phone/notification";
import { notificationStates } from "@repo/ui/states/notification";
import { ReleaseLine } from "@repo/ui/phone/release-line";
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
import { MessageLine } from "@repo/ui/phone/message-line";
import { messageLineStates } from "@repo/ui/states/message-line";
import { MessageNotice } from "@repo/ui/phone/message-notice";
import { messageNoticeStates } from "@repo/ui/states/message-notice";
import { MovedInTile } from "@repo/ui/phone/moved-in";
import { movedInStates } from "@repo/ui/states/moved-in";
import { NewPill } from "@repo/ui/phone/new-pill";
import { newPillStates } from "@repo/ui/states/new-pill";
import { ReadLine } from "@repo/ui/phone/read-mark";
import { readMarkStates } from "@repo/ui/states/read-mark";
import { ThreadSummary } from "@repo/ui/phone/thread-summary";
import { threadSummaryStates } from "@repo/ui/states/thread-summary";
import { TypingRow } from "@repo/ui/phone/typing-row";
import { typingRowStates } from "@repo/ui/states/typing-row";
import { UnreadPill } from "@repo/ui/phone/unread-pill";
import { unreadPillStates } from "@repo/ui/states/unread-pill";
import { replyQuoteStates } from "@repo/ui/states/reply-quote";
import { useState, type ComponentProps } from "react";
import { Image } from "expo-image";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  BETWEEN_WORDS,
  CONTROL_WORDS,
  moreLabel,
  RUSH_BOUNTY_WORDS,
  TOAST_UNDO_WORD,
} from "@repo/validation";
import { paper } from "@repo/theme/paper";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { Adding } from "@repo/ui/phone/adding";
import { TickBox } from "@repo/ui/phone/box";
import { ClassCard } from "@repo/ui/phone/class-card";
import { CodeCard } from "@repo/ui/phone/code-card";
import { CodeStage } from "@repo/ui/phone/code-stage";
import { DayTicket, OpenedDay } from "@repo/ui/phone/day-ticket";
import { Decision } from "@repo/ui/phone/decision";
import { EventTicket } from "@repo/ui/phone/event-ticket";
import { FileTile } from "@repo/ui/phone/file-tile";
import { DensityPicture } from "@repo/ui/phone/density-picture";
import type { ShapeSetName } from "@repo/theme/tokens";
import { KindBar, KindDay, KindTicket } from "@repo/ui/phone/kind-mark";
import { Tally, TallyTile } from "@repo/ui/phone/tally";
import { QuestBoard, QuestNotice } from "@repo/ui/phone/quest-board";
import { History } from "@repo/ui/phone/history";
import { Note as WrittenNote } from "@repo/ui/phone/note";
import { PaperChip } from "@repo/ui/phone/paper-chip";
import { Point, Points } from "@repo/ui/phone/points";
import {
  OpenedProspect,
  ProspectCard,
  ProspectFace,
  StageDot,
} from "@repo/ui/phone/prospect";
import { Ballot, BallotSteps } from "@repo/ui/phone/ballot";
import { Rating } from "@repo/ui/phone/rating";
import {
  OpenedTask,
  TaskCard,
  TaskStep,
  WrittenTask,
} from "@repo/ui/phone/task-card";
import { Ticket } from "@repo/ui/phone/ticket";
import { Wall, WallDay, WallWeek } from "@repo/ui/phone/wall";
import { OnHouseProvider } from "@repo/ui/phone/stands-on";
import { addButtonStates } from "@repo/ui/states/add-button";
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
import { ComposerQuote } from "@repo/ui/phone/composer-quote";
import { HeldLine } from "@repo/ui/phone/held-line";
import { WaitingCard } from "@repo/ui/phone/waiting-card";
import { UploadTiles, WaitingGif } from "@repo/ui/phone/waiting-picture";
import { decisionStates } from "@repo/ui/states/decision";
import { historyStates } from "@repo/ui/states/history";
import { noteStates } from "@repo/ui/states/note";
import { pointStates } from "@repo/ui/states/points";
import {
  openedProspectStates,
  prospectCardStates,
} from "@repo/ui/states/prospect";
import { ballotStates, ballotStepsStates } from "@repo/ui/states/ballot";
import { ratingStates } from "@repo/ui/states/rating";
import { addingStates } from "@repo/ui/states/adding";
import { dayTicketStates, openedDayStates } from "@repo/ui/states/day-ticket";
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
  EmojiLine,
  EmojiSectionName,
  EmojiSections,
  NoEmoji,
  SkinToneButton,
  SkinTones,
} from "@repo/ui/phone/emoji-grid";
import { GifGrid, GifPlaces } from "@repo/ui/phone/gif-grid";
import { rowStates } from "@repo/ui/states/row";
import { tallyStates, tallyTileStates } from "@repo/ui/states/tally";
import { questNoticeStates } from "@repo/ui/states/quest-board";
import { paperChipStates } from "@repo/ui/states/paper-chip";
import {
  openedTaskStates,
  taskCardStates,
  taskStepStates,
  writtenTaskStates,
} from "@repo/ui/states/task-card";
import {
  plateTileStates,
  plateStates,
  smallPlateStates,
} from "@repo/ui/states/plate";
import { ticketStates } from "@repo/ui/states/ticket";
import { wallDayStates } from "@repo/ui/states/wall";
import { BulletBox } from "@repo/ui/phone/bullet-box";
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
} from "@repo/ui/phone/chat-card";
import { ChatChoice, ChatChoices } from "@repo/ui/phone/chat-choice";
import { ChatOffers } from "@repo/ui/phone/chat-offer";
import { ForwardedCard } from "@repo/ui/phone/forwarded-card";
import { ChatBackground } from "@repo/ui/phone/chat-background";
import { PinnedMessage } from "@repo/ui/phone/pinned-message";
import { ScheduledCount } from "@repo/ui/phone/scheduled-count";
import { scheduledCountStates } from "@repo/ui/states/scheduled-count";
import { TimeAnswers } from "@repo/ui/phone/time-answers";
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
import { AtInset } from "@repo/ui/phone/edge";
import { Button } from "@repo/ui/phone/button";
import { IconButton } from "@repo/ui/phone/icon-button";
import { Checkbox, Radio } from "@repo/ui/phone/checkbox";
import { Chip } from "@repo/ui/phone/chip";
import { DateField } from "@repo/ui/phone/date-field";
import { DayAndTime } from "@repo/ui/phone/day-and-time";
import { TypeRow } from "@repo/ui/phone/form-row";
import { FormTitle } from "@repo/ui/phone/form-title";
import { dayAndTimeStates } from "@repo/ui/states/day-and-time";
import { typeRowStates } from "@repo/ui/states/form-row";
import { formTitleStates } from "@repo/ui/states/form-title";
import { TimeField } from "@repo/ui/phone/time-field";
import { Dialog } from "@repo/ui/phone/dialog";
import { Face } from "@repo/ui/phone/face";
import { FaceStack } from "@repo/ui/phone/face-stack";
import { Field, SearchField, TextArea, TextField } from "@repo/ui/phone/field";
import { NumberField } from "@repo/ui/phone/number-field";
import type { PageFilter } from "@repo/ui/phone/filters";
import { Glass, type GlassMode } from "@repo/ui/phone/glass";
import { Bar, type BarPlace } from "@repo/ui/phone/bar";
import { useFloatingBarRoom } from "@repo/ui/phone/bar-foot";
import { Header } from "../ui/header";
import { floatPanel } from "@repo/ui/phone/float";
import { LongPress, type MenuEntry, MoreMenu } from "@repo/ui/phone/menu";
import {
  MenuHeading,
  MenuLine,
  menuRow,
  MenuRowBody,
  OptionBody,
  MenuTile,
  MenuTiles,
} from "@repo/ui/phone/menu-row";
import { MultiPicker, Picker } from "@repo/ui/phone/picker";
import {
  Plate,
  PlatePicks,
  PlateRow,
  PlateTile,
  SmallPlate,
} from "@repo/ui/phone/plate";
import { ProgressBar } from "@repo/ui/phone/progress";
import { Group } from "@repo/ui/phone/group";
import { RadioGroup, RadioPicture, RadioRow } from "@repo/ui/phone/radio";
import { Row } from "@repo/ui/phone/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { LinkButton } from "@repo/ui/phone/link-button";
import { UnreadCount, UnreadDot } from "@repo/ui/phone/unread";
import { Choice } from "@repo/ui/phone/segments";
import { AddButton } from "@repo/ui/phone/add-button";
import { AddLine } from "@repo/ui/phone/add-line";
import { Sortable } from "@repo/ui/phone/sortable";
import { Sheet } from "@repo/ui/phone/sheet";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { ErrorCard } from "@repo/ui/phone/error-card";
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
} from "@repo/ui/phone/skeleton";
import { Switch } from "@repo/ui/phone/switch";
import { LockedValue, ViewOnly } from "@repo/ui/phone/locked";
import { wordMarkStates } from "@repo/ui/states/word-mark";
import { StatusSymbol, WordMark } from "@repo/ui/phone/word-mark";
import { Symbol } from "@repo/ui/phone/symbol";
import { toast } from "@repo/ui/phone/toast";
import { DraftRestored, useUnsavedGuard } from "@repo/ui/phone/unsaved-guard";
import { ViewSections } from "@repo/ui/phone/view-word";
import { ViewWord } from "@repo/ui/phone/view-word";
import {
  Line,
  Note,
  PEOPLE,
  ROLES,
  type Say,
  Section,
  Stack,
  tintOf,
} from "./gallery-kit";
import { Groups } from "./gallery-groups";
import { Marks } from "./gallery-marks";
import { Intelligence } from "./gallery-intelligence";
import { Photos } from "./gallery-photos";
import { Start } from "./gallery-start";
import { AnswerPills } from "@repo/ui/phone/answer-pills";

const GLASS_MODES: readonly {
  mode: GlassMode;
  label: string;
  where: string;
}[] = [
  { mode: "system", label: "System", where: "iPhone on iOS 26" },
  { mode: "blur", label: "Blur", where: "Older iPhone, Android 12 chrome" },
  { mode: "tinted", label: "Near solid", where: "Older Android, the bar" },
  { mode: "solid", label: "Solid", where: "Reduce Transparency" },
];

type Answer = "yes" | "no" | "abstain";
const ANSWERS: readonly { answer: Answer; label: string }[] = [
  { answer: "yes", label: "Yes" },
  { answer: "no", label: "No" },
  { answer: "abstain", label: "Abstain" },
];

/** A picture for the parts of a message that hold one. */
const SamplePicture = () => (
  <Image
    source={{ uri: SAMPLE_PICTURE }}
    style={StyleSheet.absoluteFill}
    accessible={false}
  />
);

/** The day the gallery's day marks are for. */
const SAMPLE_DAY = { date: "19", month: "Dec" };

/** Who votes, and how many hold each role. */
const VOTERS = [
  { role: "Actives", people: 47 },
  { role: "New Member", people: 12 },
  { role: "Alumni", people: 31 },
] as const;

/** The colors its states are drawn in: a bright one, a dark one, and none of its own. */
const PLATE_COLOURS = [
  ...new Set(Object.values(plateStates).map(({ props }) => props.color)),
];

function Plates() {
  const [on, setOn] = useState(true);
  const [role, setRole] = useState("new");
  // The samples' leads and ends are words, which the phone puts in a `Text`.
  const words = (said: unknown) =>
    typeof said === "string" ? <Text>{said}</Text> : null;
  return (
    <Stack>
      {Object.entries(plateStates).map(
        ([
          state,
          {
            props: { lead, end, ...plate },
            rows,
          },
        ]) => (
          <View key={state} style={styles.ticket}>
            <Plate {...plate} lead={words(lead)} end={words(end)}>
              {rows.map(({ children, ...row }) => (
                <PlateRow key={row.label} {...row}>
                  {words(children)}
                </PlateRow>
              ))}
            </Plate>
            <Note>{state}</Note>
          </View>
        ),
      )}
      {PLATE_COLOURS.map((colour) => (
        <View key={colour} style={styles.ticket}>
          <Plate
            color={colour}
            name="Join link"
            end={
              <Switch
                label={`Join link on ${colour}`}
                track="gallery: plate"
                checked={on}
                onCheckedChange={setOn}
              />
            }
          >
            {Object.entries(plateTileStates).map(
              ([
                state,
                {
                  props: { end, ...address },
                },
              ]) => (
                <PlateTile key={state} {...address} end={words(end)} />
              ),
            )}
            <PlatePicks>
              <Picker<string>
                size="small"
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
                size="small"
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
                track="gallery: plate ends"
                checked={!on}
                onCheckedChange={(off) => setOn(!off)}
              />
            </PlateRow>
            <PlateRow label="School">
              <LockedValue>Westfield University</LockedValue>
            </PlateRow>
          </Plate>
          <Note>{`controls on ${colour}`}</Note>
        </View>
      ))}
      {Object.entries(smallPlateStates).map(
        ([
          state,
          {
            props: { lead, end, ...plate },
          },
        ]) => (
          <View key={state} style={styles.ticket}>
            <SmallPlate {...plate} lead={words(lead)} end={words(end)} />
            <Note>{state}</Note>
          </View>
        ),
      )}
    </Stack>
  );
}

/** Samples of how far along something is. */
const PROGRESS = { some: 0.6, then: { share: 0.2, tone: "late" } } as const;

/** Glass, buttons, symbols, faces and chips. */
export function Controls({
  say,
  linked,
  onLinked,
}: {
  say: Say;
  linked: boolean;
  onLinked: (linked: boolean) => void;
}) {
  const [following, setFollowing] = useState(true);
  const [going, setGoing] = useState("Yes");
  const [people, setPeople] = useState(["Jordan Ellis", "Devin Okafor"]);
  return (
    <>
      <Section title="Glass">
        <View style={styles.glassRow}>
          {GLASS_MODES.map(({ mode, label, where }) => (
            <View key={mode} style={styles.glassCell}>
              <Glass mode={mode} style={styles.glassSample}>
                <Symbol name="chat" />
              </Glass>
              <Text style={styles.cellTitle}>{label}</Text>
              <Text style={styles.cellMeta}>{where}</Text>
            </View>
          ))}
        </View>
      </Section>

      <Section title="Buttons">
        <Line>
          {Object.entries(buttonStates).map(([state, said]) => (
            <OnHouseProvider key={state} value={said.stands?.onHouse ?? false}>
              <Button {...said.props} onPress={() => say(said.props.label)} />
            </OnHouseProvider>
          ))}
        </Line>
        <Note>Greyed until it can be done: a press says why</Note>
        <Line>
          <Button
            variant="main"
            label="Mark done"
            unmet={linked ? null : "Add the link first"}
            onPress={() => say("Mark done")}
          />
          <Button
            label={linked ? "Remove the link" : "Add the link"}
            onPress={() => onLinked(!linked)}
          />
        </Line>
      </Section>

      <Section title="Icon buttons">
        <Line>
          {Object.entries(iconButtonStates).map(([state, said]) => (
            <IconButton
              key={state}
              {...said.props}
              disabled={said.off}
              onPress={() => say(said.props.label)}
            />
          ))}
          {Object.entries(addButtonStates).map(([state, { props }]) => (
            <AddButton key={state} {...props} />
          ))}
        </Line>
        <Note>On glass, over a drawn sky, and with its menu open</Note>
        <Line>
          <IconButton
            surface="glass"
            symbol="search"
            label={CONTROL_WORDS.search}
            onPress={() => say("Search")}
          />
          <IconButton
            surface="glass"
            symbol="filter"
            tone="on"
            label="Filter, 2 on"
            onPress={() => say("Filter")}
          />
          <IconButton
            symbol="more"
            label="More"
            held
            onPress={() => say("More")}
          />
        </Line>
      </Section>

      <Section title="Status symbols">
        <Note>Tap one for its word</Note>
        <Line>
          <StatusSymbol status="done" />
          <StatusSymbol status="waiting" />
          <StatusSymbol status="late" />
          <StatusSymbol status="excused" />
          <StatusSymbol status="absent" />
        </Line>
        <Note>{"With the screen's own word and a second line"}</Note>
        <Line>
          <StatusSymbol
            status="done"
            word="Approved"
            detail="Luke Anders · Monday, November 2"
          />
          <StatusSymbol
            status="waiting"
            word="Waiting for approval"
            detail="Sent Sunday, November 22"
          />
          <StatusSymbol status="absent" word="Not approved" />
        </Line>
        <Note>Facts and locks</Note>
        <Line>
          {Object.entries(wordMarkStates).map(([state, { is }]) => (
            <WordMark key={state} is={is} />
          ))}
        </Line>
      </Section>

      <Section title="Faces">
        <Line>
          {Object.entries(faceStates).map(([state, { props }]) => (
            <Face key={state} {...props} />
          ))}
          <Face
            name="Tess Vaughn"
            tint={tintOf(1)}
            size="medium"
            badge={<Symbol name="messages" size="badge" />}
          />
        </Line>
        <Note>Several, and several over a photo</Note>
        <Line>
          {Object.entries(faceStackStates).map(([state, stack]) => (
            <FaceStack key={state} {...stack}>
              {["Maya Kim", "Cole Hartman", "Jordan Ellis"].map((name, at) => (
                <Face key={name} name={name} tint={tintOf(at)} size="small" />
              ))}
            </FaceStack>
          ))}
        </Line>
      </Section>

      <Section title="Checkboxes and radios">
        <Stack>
          {Object.entries(checkboxStates).map(([state, box]) => (
            <Checkbox
              key={state}
              {...box}
              track="Gallery checkbox"
              onCheckedChange={() => say(state)}
            >
              {state}
            </Checkbox>
          ))}
        </Stack>
        <Note>One of a few</Note>
        <Stack>
          <View accessibilityRole="radiogroup" accessibilityLabel="Going">
            {["Yes", "No"].map((words) => (
              <Radio
                key={words}
                checked={going === words}
                track="Gallery radio"
                onPick={() => setGoing(words)}
              >
                {words}
              </Radio>
            ))}
          </View>
        </Stack>
      </Section>

      <Section title="Chips">
        <Line>
          {Object.entries(chipStates).map(([state, { props }]) => (
            <Chip key={state} {...props} />
          ))}
        </Line>
        <Note>A chip that turns on and off</Note>
        <Line>
          <Chip
            label="Following"
            pressed={following}
            onPress={() => setFollowing((before) => !before)}
          />
          <Chip
            label="Channels"
            pressed={false}
            onPress={() => say("Channels")}
          />
        </Line>
        <Note>A picked value is a pill with an X</Note>
        <Line>
          {people.map((name, index) => (
            <Chip
              key={name}
              label={name}
              lead={<Face name={name} tint={tintOf(index + 2)} size="small" />}
              removeLabel={`Remove ${name}`}
              onRemove={() =>
                setPeople((before) => before.filter((each) => each !== name))
              }
            />
          ))}
          {people.length < 2 ? (
            <LinkButton
              label="Put them back"
              onPress={() => setPeople(["Jordan Ellis", "Devin Okafor"])}
            />
          ) : null}
        </Line>
      </Section>
    </>
  );
}

type Loading = "loaded" | "loading" | "failed" | "empty";

/** A failure that trying again can fix, and one that would be refused again. */
const NO_ANSWER = Object.assign(new Error("Server error"), { status: 503 });

/** Section headers, groups and rows, tabs, and the three states of a list. */
/** The boards' agenda (R15Meetings), for the sortable list. */
const AGENDA_SAMPLE = [
  {
    key: "a1",
    text: "Whether seniors keep their parking spots",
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

/** What a sample file's tile says: its letters, or the app's own mark. */
function tileSays({ says }: ComponentProps<typeof FileTile>) {
  return typeof says === "string"
    ? says
    : { mark: <Symbol name="document" tint={paper.ink} /> };
}

function GallerySortable({ say }: { say: Say }) {
  const [rows, setRows] = useState(AGENDA_SAMPLE);
  return (
    <Sortable
      label="Agenda"
      movable
      onMove={(from, to) =>
        setRows((current) => {
          const next = [...current];
          const [row] = next.splice(from, 1);
          if (row) next.splice(to, 0, row);
          return next;
        })
      }
      rows={rows.map((row) => ({
        key: row.key,
        label: row.text,
        title: row.text,
        meta: row.meta,
        menu: [
          {
            label: "Indent",
            icon: "indent",
            onSelect: () => say(`Indented ${row.text}`),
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
      }))}
    >
      <AddLine
        label="Add an agenda item"
        placeholder="Add an item"
        onAdd={(line) => {
          const clean = line.trim();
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
  );
}

const TYPE_CHIP = paperChipStates["a type to pick"]!.props;
const SOMEBODY = prospectCardStates["one to reach out to"]!.props;
const NEW_EVENT = eventTicketStates["a new one, with no type yet"]!.props;

export function Lists({ say }: { say: Say }) {
  const [folded, setFolded] = useState(false);
  const [state, setState] = useState<Loading>("loaded");
  const [tab, setTab] = useState<"about" | "points" | "hours">("about");
  const [retrying, setRetrying] = useState(false);
  const rowMenu = (name: string): MenuEntry[] => [
    {
      label: "Message",
      icon: "message",
      onSelect: () => say(`Message ${name}`),
    },
    { label: "Copy link", icon: "link", onSelect: () => say("Copy link") },
    "separator",
    {
      label: "Remove from the chapter",
      icon: "delete",
      danger: true,
      onSelect: () => say(`Remove ${name}`),
    },
  ];
  const corner = (surface: "paper" | "card") => (
    <IconButton
      surface={surface}
      label="Close"
      symbol="close"
      onPress={() => say("Close")}
    />
  );
  return (
    <>
      <Section title="Ticket">
        <Stack>
          {Object.entries(ticketStates).map(([state, { props }]) => (
            <View key={state} style={styles.ticket}>
              <Ticket {...props} />
              <Note>{state}</Note>
            </View>
          ))}
        </Stack>
      </Section>
      <Section title="Task card">
        <Stack>
          {Object.entries(taskCardStates).map(
            ([
              state,
              {
                props: { lead, end, ...card },
              },
            ]) => (
              <View key={state} style={styles.ticket}>
                <TaskCard
                  {...card}
                  lead={
                    lead && (
                      <Face
                        name="Devin Okafor"
                        size={card.small ? "small" : "medium"}
                      />
                    )
                  }
                  end={end && <Face name="Sam Abernathy" size="small" />}
                />
                <Note>{state}</Note>
              </View>
            ),
          )}
        </Stack>
      </Section>
      <Section title="A code to scan">
        <Stack>
          {Object.entries(codeCardStates).map(([state, { props }]) => (
            <View key={state} style={styles.ticket}>
              <CodeCard {...props} />
              <Note>{state}</Note>
            </View>
          ))}
          {Object.entries(codeStageStates).map(([state, { props }]) => (
            <View key={state} style={styles.wholeCode}>
              <CodeStage {...props} />
              <Note>{`${state}, full screen`}</Note>
            </View>
          ))}
        </Stack>
      </Section>
      <Section title="Meeting, class and file">
        <Stack>
          {Object.entries(dayTicketStates).map(([state, { props }]) => (
            <View key={state} style={styles.ticket}>
              <DayTicket {...props} />
              <Note>{state}</Note>
            </View>
          ))}
          {Object.entries(classCardStates).map(([state, { props }]) => (
            <View key={state} style={styles.ticket}>
              <ClassCard {...props} />
              <Note>{state}</Note>
            </View>
          ))}
          {Object.entries(fileTileStates).map(([state, { props }]) => (
            <View key={state} style={styles.ticket}>
              <FileTile {...props} says={tileSays(props)} />
              <Note>{state}</Note>
            </View>
          ))}
          {Object.entries(kindMarkStates).map(([state, props]) => (
            <Line key={state}>
              <KindTicket {...props} />
              <KindBar {...props} />
              <KindDay {...props} day={SAMPLE_DAY} />
              <Note>{state}</Note>
            </Line>
          ))}
        </Stack>
      </Section>
      <Section title="Event ticket">
        <Stack>
          {Object.entries(eventTicketStates).map(
            ([
              state,
              {
                props: { menu, children, ...props },
              },
            ]) => (
              <View key={state} style={styles.ticket}>
                <EventTicket {...props} menu={menu && corner("paper")}>
                  {children && <PaperChip {...TYPE_CHIP} />}
                </EventTicket>
                <Note>{state}</Note>
              </View>
            ),
          )}
        </Stack>
      </Section>
      <Section title="Minutes">
        <Stack>
          {Object.entries(openedDayStates).map(
            ([
              state,
              {
                props: { day, faces, menu, children, ...props },
              },
            ]) => (
              <View key={state} style={styles.ticket}>
                <OpenedDay
                  {...props}
                  day={
                    "mark" in day
                      ? { mark: <Symbol name="calendar" tint={paper.ink} /> }
                      : day
                  }
                  faces={faces && <Face name="Aaron Whitfield" size="small" />}
                  menu={menu && corner("card")}
                >
                  {children && <PaperChip {...TYPE_CHIP} />}
                </OpenedDay>
                <Note>{state}</Note>
              </View>
            ),
          )}
          <Points>
            {Object.entries(pointStates).map(([state, { props }]) => (
              <Point key={state} {...props} />
            ))}
          </Points>
          {Object.entries(addingStates).map(([state, { props }]) => (
            <Adding key={state} {...props} />
          ))}
          {Object.entries(decisionStates).map(
            ([
              state,
              {
                props: { children, ...props },
              },
            ]) => (
              <View key={state} style={styles.ticket}>
                <Decision {...props}>
                  {children && <PaperChip {...TYPE_CHIP} />}
                </Decision>
                <Note>{state}</Note>
              </View>
            ),
          )}
          {Object.entries(writtenTaskStates).map(
            ([
              state,
              {
                props: { menu, children, ...props },
              },
            ]) => (
              <View key={state} style={styles.ticket}>
                <WrittenTask
                  {...props}
                  lead={<TickBox state="free" />}
                  menu={menu && corner("card")}
                >
                  {children && <PaperChip {...TYPE_CHIP} />}
                </WrittenTask>
                <Note>{state}</Note>
              </View>
            ),
          )}
        </Stack>
      </Section>
      <Section title="Opened task">
        <Stack>
          {Object.entries(openedTaskStates).map(
            ([
              state,
              {
                props: { lead, menu, children, ...props },
              },
            ]) => (
              <View key={state} style={styles.ticket}>
                <OpenedTask
                  {...props}
                  lead={lead && <Face name="Devin Okafor" size="medium" />}
                  menu={
                    menu && (
                      <IconButton
                        label="Close"
                        symbol="close"
                        onPress={() => say("Close")}
                      />
                    )
                  }
                >
                  {children &&
                    Object.entries(taskStepStates).map(([step, { props }]) => (
                      <TaskStep key={step} {...props} />
                    ))}
                </OpenedTask>
                <Note>{state}</Note>
              </View>
            ),
          )}
        </Stack>
      </Section>
      <Section title="Prospect and rating">
        <Stack>
          {Object.entries(prospectCardStates).map(([state, { props }]) => (
            <View key={state} style={styles.ticket}>
              <ProspectCard {...props} />
              <Note>{state}</Note>
            </View>
          ))}
          {Object.entries(openedProspectStates).map(
            ([
              state,
              {
                props: { menu, ...props },
              },
            ]) => (
              <View key={state} style={styles.ticket}>
                <OpenedProspect
                  {...props}
                  menu={
                    menu && (
                      <IconButton
                        label="Close"
                        symbol="close"
                        onPress={() => say("Close")}
                      />
                    )
                  }
                />
                <Note>{state}</Note>
              </View>
            ),
          )}
          <View style={styles.chips}>
            <ProspectFace {...SOMEBODY} />
            <StageDot {...SOMEBODY} />
          </View>
          {Object.entries(ratingStates).map(([state, { props }]) => (
            <View key={state} style={styles.ticket}>
              <Rating {...props} />
              <Note>{state}</Note>
            </View>
          ))}
        </Stack>
      </Section>
      <Section title="Ballot">
        <Stack>
          {Object.entries(ballotStates).map(([state, drawn]) => (
            <View key={state} style={styles.ticket}>
              <Ballot
                {...drawn.props}
                facts={drawn.props.facts?.map((fact) => ({
                  ...fact,
                  symbol: <Symbol name="people" />,
                }))}
              />
              <Note>{state}</Note>
            </View>
          ))}
          {Object.entries(ballotStepsStates).map(([state, { props }]) => (
            <View key={state} style={styles.ticket}>
              <BallotSteps {...props} />
              <Note>{state}</Note>
            </View>
          ))}
        </Stack>
      </Section>
      <Section title="Notes and history">
        <Stack>
          {Object.entries(noteStates).map(
            ([
              state,
              {
                props: { menu, ...props },
              },
            ]) => (
              <View key={state} style={styles.ticket}>
                <WrittenNote
                  {...props}
                  face={<Face name="Devin Okafor" size="medium" />}
                  menu={
                    menu && (
                      <IconButton
                        label="Close"
                        symbol="close"
                        onPress={() => say("Close")}
                      />
                    )
                  }
                />
                <Note>{state}</Note>
              </View>
            ),
          )}
          {Object.entries(historyStates).map(([state, drawn]) => (
            <View key={state} style={styles.ticket}>
              <History
                items={drawn.props.items.map((item) => ({
                  ...item,
                  symbol: <Symbol name="people" tint={color.textMuted} />,
                  end: item.end && (
                    <Symbol name="lock" size="small" tint={color.textMuted} />
                  ),
                }))}
              />
              <Note>{state}</Note>
            </View>
          ))}
        </Stack>
      </Section>
      <Section title="Chip on a card">
        <Stack>
          <EventTicket {...NEW_EVENT}>
            <View style={styles.chips}>
              {Object.entries(paperChipStates).map(([state, { props }]) => (
                <PaperChip key={state} {...props} />
              ))}
            </View>
          </EventTicket>
        </Stack>
      </Section>
      <Section title="Wall">
        <Stack>
          {Object.entries(wallDayStates).map(([state, { props }]) => (
            <View key={state} style={styles.ticket}>
              <Wall month="December" letters={["S"]}>
                <WallWeek>
                  <WallDay {...props} />
                </WallWeek>
              </Wall>
              <Note>{state}</Note>
            </View>
          ))}
        </Stack>
      </Section>
      <Section title="Plate">
        <Plates />
      </Section>
      <Section title="Tally">
        <Stack>
          {Object.entries(tallyStates).map(([state, { props }]) => (
            <View key={state} style={styles.ticket}>
              <Tally {...props} />
              <Note>{state}</Note>
            </View>
          ))}
          {Object.entries(tallyTileStates).map(([state, { props }]) => (
            <View key={state} style={styles.ticket}>
              <TallyTile {...props} />
              <Note>{state}</Note>
            </View>
          ))}
        </Stack>
      </Section>
      <Section title="Quest board">
        <QuestBoard title={RUSH_BOUNTY_WORDS.board}>
          {Object.entries(questNoticeStates).map(([state, { props }]) => (
            <QuestNotice key={state} {...props} />
          ))}
        </QuestBoard>
      </Section>
      <Section title="Section header">
        {Object.entries(sectionHeaderStates).map(
          ([state, { props, action, add }]) => (
            <SectionHeader
              key={state}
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
                        onSelect: () => say(add),
                      },
                    ]}
                  />
                )
              }
              action={
                action && (
                  <LinkButton
                    label={action}
                    track="gallery: action"
                    onPress={() => say(action)}
                  />
                )
              }
            />
          ),
        )}
        <Line>
          {Object.entries(linkButtonStates).map(([state, { props }]) => (
            <LinkButton key={state} {...props} onPress={() => say(state)} />
          ))}
        </Line>
        <Line>
          <UnreadDot />
          {Object.entries(unreadStates).map(([state, { props }]) => (
            <UnreadCount key={state} {...props} />
          ))}
        </Line>
        <SectionHeader
          title="People"
          count="4 people · 1 done"
          action={
            <LinkButton label="Add people" onPress={() => say("Add people")} />
          }
        />
        <SectionHeader
          title="Notifications"
          action={
            <LinkButton
              label="Mark all read"
              disabled
              onPress={() => say("Mark all read")}
            />
          }
        />
        <SectionHeader
          title="Not here"
          count={11}
          folded={folded}
          onFoldedChange={setFolded}
        />
        {folded ? null : (
          <Group>
            <Row
              size="base"
              lead={<Face name="Marcus Hale" tint={tintOf(1)} />}
              title="Marcus Hale"
            />
            <Row
              size="base"
              lead={<Face name="Owen Park" tint={tintOf(3)} />}
              title="Owen Park"
            />
          </Group>
        )}
      </Section>

      <Section title="Rows">
        <Note>Press and hold a person for their menu</Note>
        <Group>
          {PEOPLE.map((person, index) => (
            <Row
              key={person.id}
              lead={
                <Face name={person.name} tint={tintOf(index)} size="medium" />
              }
              title={person.name}
              meta={person.meta}
              current={index === 1}
              trailing={
                index === 0 ? (
                  <StatusSymbol status="done" word="Here" />
                ) : index === 2 ? (
                  <StatusSymbol status="late" detail="7:02 PM" />
                ) : undefined
              }
              onOpen={() => say(`Opened ${person.name}`)}
              menu={rowMenu(person.name)}
            />
          ))}
        </Group>
        <Note>Every way a row reads</Note>
        <Group>
          {Object.entries(rowStates).map(([state, { props }]) => (
            <Row key={state} track="Gallery row" {...props} />
          ))}
        </Group>
      </Section>

      <Section title="Sortable and Add line">
        <Note>
          {
            "Put a finger on a grip to move a row; a screen reader gets Move up and Move down. The row's ... or a long press opens its menu, and Add an item is the last row"
          }
        </Note>
        <GallerySortable say={say} />
        <Note>Read only, folded at five: no grips, no menu</Note>
        <Sortable
          label="Agenda"
          movable={false}
          onMove={() => {}}
          rows={AGENDA_SAMPLE.slice(0, 2).map((row, index) => ({
            key: row.key,
            label: row.text,
            title: row.text,
            meta: row.meta,
            lead: <Text style={styles.count}>{`${index + 1}.`}</Text>,
          }))}
        />
      </Section>

      <Section title="Sections">
        <ViewSections
          label="Maya Kim"
          value={tab}
          onChange={setTab}
          sections={[
            {
              value: "about",
              label: "About",
              content: (
                <Group>
                  <Row size="base" title="Computer Science" meta="Major" />
                </Group>
              ),
            },
            {
              value: "points",
              label: "Points",
              count: 47,
              content: (
                <Group>
                  <Row size="base" title="Chapter" meta="10 points" />
                </Group>
              ),
            },
            {
              value: "hours",
              label: "Hours",
              content: (
                <Group>
                  <Row
                    size="base"
                    title="Campus cleanup"
                    meta="Sunday, November 22 · 1 hour"
                    trailing={
                      <StatusSymbol
                        status="waiting"
                        word="Waiting for approval"
                      />
                    }
                  />
                </Group>
              ),
            },
          ]}
        />
      </Section>

      <Section title="Progress">
        <Stack>
          <ProgressBar share={PROGRESS.some} />
          <ProgressBar share={PROGRESS.some} then={PROGRESS.then} />
        </Stack>
      </Section>

      <Section title="Empty, loading, and a part that failed">
        <Line>
          <Choice
            label="What the list shows"
            value={state}
            onChange={setState}
            options={[
              { value: "loaded", label: "Loaded" },
              { value: "loading", label: "Loading" },
              { value: "failed", label: "Failed" },
              { value: "empty", label: "Empty" },
            ]}
          />
        </Line>
        {state === "failed" ? (
          <ErrorCard
            title="The directory didn't load"
            error={NO_ANSWER}
            retrying={retrying}
            onRetry={() => {
              setRetrying(true);
              setTimeout(() => {
                setRetrying(false);
                setState("loaded");
              }, 1200);
            }}
          />
        ) : (
          <Group>
            {state === "loading" ? (
              <Skeleton label="Loading the directory">
                <SkeletonRow width="long" />
                <SkeletonRow />
                <SkeletonRow width="long" />
              </Skeleton>
            ) : state === "empty" ? (
              <EmptyLine
                line="No tasks yet."
                action={
                  <LinkButton
                    label="Give a task"
                    onPress={() => say("Give a task")}
                  />
                }
              />
            ) : (
              PEOPLE.slice(0, 3).map((person, index) => (
                <Row
                  key={person.id}
                  lead={
                    <Face
                      name={person.name}
                      tint={tintOf(index)}
                      size="medium"
                    />
                  }
                  title={person.name}
                  meta={person.meta}
                />
              ))
            )}
          </Group>
        )}
        <Note>What a failure can be</Note>
        {Object.entries(errorCardStates).map(([state, { props }]) => (
          <ErrorCard key={state} {...props} />
        ))}
        <Note>Nothing there, and not known yet</Note>
        <Group>
          {Object.entries(emptyLineStates).map(([state, { props }]) => (
            <EmptyLine key={state} {...props} />
          ))}
        </Group>
        {Object.entries(emptyPlaceStates).map(([state, { props }]) => (
          <EmptyPlace key={state} {...props} />
        ))}
        <Note>Every shape that loads</Note>
        <Skeleton label="Loading">
          <View style={styles.loading}>
            <Group>
              {Object.entries(skeletonRowStates).map(([state, { props }]) => (
                <SkeletonRow key={state} {...props} />
              ))}
            </Group>
            {Object.entries(skeletonHeadingStates).map(([state, { props }]) => (
              <SkeletonHeading key={state} {...props} />
            ))}
            {Object.entries(skeletonTicketStates).map(([state, { props }]) => (
              <SkeletonTicket key={state} {...props} />
            ))}
            <SkeletonTasks />
            <SkeletonClassCards />
            <Stack>
              {Object.entries(skeletonLineStates).map(([state, { props }]) => (
                <SkeletonLine key={state} {...props} />
              ))}
              {Object.entries(skeletonWordsStates).map(([state, { props }]) => (
                <SkeletonWords key={state} {...props} />
              ))}
              {Object.entries(skeletonControlStates).map(
                ([state, { props }]) => (
                  <SkeletonControl key={state} {...props} />
                ),
              )}
            </Stack>
            <Line>
              {Object.entries(skeletonFaceStates).map(([state, { props }]) => (
                <SkeletonFace key={state} {...props} />
              ))}
            </Line>
          </View>
        </Skeleton>
      </Section>
    </>
  );
}

/** A list's filters: how it is sorted, and one of the two others on. */
function useSampleFilters(): PageFilter {
  const [picked, setPicked] = useState<Record<string, string>>({
    class: "2027",
  });
  const row = (key: string, label: string, ...options: string[]) => ({
    key,
    label,
    options: options.map((value) => ({ value, label: value })),
    value: picked[key] ?? options[0]!,
    anyValue: options[0]!,
    onChange: (value: string) => setPicked({ ...picked, [key]: value }),
  });
  return {
    rows: [
      { ...row("order", "Sort by", "Name", "Class year"), isSort: true },
      row("role", "Role", "Any role", "Exec board"),
      row("class", "Class year", "Any year", "2027", "2028"),
    ],
    fact: "12 of 41",
  };
}

/** Fields, pickers, choices, filters and the unsaved-changes guard. */
export function Forms({ say }: { say: Say }) {
  const [name, setName] = useState("Maya Kim");
  const [major, setMajor] = useState("Computer Science");
  const [bio, setBio] = useState("");
  const [bullets, setBullets] = useState(
    "Formal moves to Saturday, February 20.\nKitchen crews go from two people to three in the spring.",
  );
  const [query, setQuery] = useState("");
  const [days, setDays] = useState("7");
  const [left, setLeft] = useState(false);
  const [sort, setSort] = useState<string | null>("class");
  const [role, setRole] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>("2026-12-12");
  const [due, setDue] = useState<string | null>(null);
  const [starts, setStarts] = useState<string | null>("18:30");
  const [ends, setEnds] = useState<string | null>(null);
  const [endDay, setEndDay] = useState<string | null>("2026-12-11");
  const [endAt, setEndAt] = useState<string | null>("17:00");
  const [which, setWhich] = useState<"this" | "upcoming">("this");
  const [density, setDensity] = useState<ShapeSetName>("balanced");
  const [proof, setProof] = useState<"none" | "photo" | "link">("none");
  const [mark, setMark] = useState<"here" | "late" | "excused" | null>(null);
  const [draft, setDraft] = useState(true);
  const [pinnedToTop, setPinnedToTop] = useState(true);
  const [voters, setVoters] = useState<readonly string[]>(["Actives"]);
  const [answer, setAnswer] = useState<Answer | null>("yes");
  const guard = useUnsavedGuard({
    changed: major !== "Computer Science",
    line: "You changed your major and have not saved it.",
  });
  return (
    <>
      <Section title="Fields">
        <Stack>
          <Field label="Name">
            <TextField value={name} onChangeText={setName} />
          </Field>
          <Field
            label="Major"
            error={left && major.trim() === "" ? "Add your major" : null}
          >
            <TextField
              value={major}
              onChangeText={setMajor}
              placeholder="What you study"
              onBlur={() => setLeft(true)}
            />
          </Field>
          <Field label="Phone">
            <TextField value="(518) 555-0117" disabled />
          </Field>
          <Field label="In a dialog">
            <TextField placeholder="Folder name" />
          </Field>
          <Field label="Bio">
            <TextArea
              value={bio}
              onChangeText={setBio}
              placeholder="A few lines about you"
            />
          </Field>
          {draft ? <DraftRestored onDiscard={() => setDraft(false)} /> : null}
        </Stack>
        <Note>Clear the major and leave the field for its error</Note>
        <Line>
          <Button
            label="Cancel"
            onPress={() =>
              guard.attempt(() => {
                setMajor("Computer Science");
                say("Left the form");
              })
            }
          />
          <Button
            variant="main"
            label="Save"
            unmet={major.trim() === "" ? "Add your major first" : null}
            onPress={() => say("Saved")}
          />
        </Line>
        <Note>Change the major, then Cancel: it asks first</Note>
      </Section>

      <Section title="Cards in a chat">
        <AtInset>
          <Stack>
            <View>
              <ChatCard>
                <CardType>Poll</CardType>
                <CardTitle text="Which day works?" />
                <ChatChoices pick="one">
                  {Object.entries(chatChoiceStates).map(
                    ([state, { props: it }]) =>
                      it.pick === "one" ? (
                        <ChatChoice
                          key={state}
                          {...it}
                          onPress={() => say(state)}
                        />
                      ) : null,
                  )}
                </ChatChoices>
                <CardFoot end={null}>6 votes · Closes tonight</CardFoot>
              </ChatCard>
              <Note>a poll: pick one</Note>
            </View>
            <View>
              <ChatCard>
                <CardType>Poll</CardType>
                <CardTitle text="What should we do?" />
                <ChatChoices pick="any">
                  {Object.entries(chatChoiceStates).map(
                    ([state, { props: it }]) =>
                      it.pick === "any" ? (
                        <ChatChoice
                          key={state}
                          {...it}
                          onPress={() => say(state)}
                        />
                      ) : null,
                  )}
                </ChatChoices>
                <CardFoot end={null}>6 votes · Closes tonight</CardFoot>
              </ChatCard>
              <Note>a poll that takes several, once it is over</Note>
            </View>
            <View>
              <ChatCard>
                <CardType>Sign-up</CardType>
                <CardTitle text="Fun run volunteers" />
                <ChatChoices pick="take">
                  {Object.entries(chatChoiceStates).map(
                    ([state, { props: it }]) =>
                      it.pick === "take" ? (
                        <ChatChoice
                          key={state}
                          {...it}
                          onPress={() => say(state)}
                        />
                      ) : null,
                  )}
                </ChatChoices>
                <CardFoot
                  end={
                    <LinkButton
                      label="Export list"
                      onPress={() => say("Export list")}
                    />
                  }
                >
                  You’re signed up for Finish line
                </CardFoot>
              </ChatCard>
              <Note>a sign-up</Note>
            </View>
            {Object.entries(timeAnswersStates).map(([state, times]) => (
              <View key={state}>
                <ChatCard>
                  <CardType>Find a time</CardType>
                  <CardTitle text="Winter retreat planning" />
                  <TimeAnswers
                    {...times}
                    saidOf={() => [{ label: "Yes", names: "You and Maya" }]}
                    onAnswer={() => say("Answered")}
                    onMake={() => say("Makes it")}
                    foot="4 of 6 answered"
                  />
                </ChatCard>
                <Note>{`find a time, ${state}`}</Note>
              </View>
            ))}
            {Object.entries(chatOfferStates).map(([state, { offers }]) => (
              <View key={state}>
                <ChatCard>
                  <CardType>Role picker</CardType>
                  <CardTitle text="Pick your interests" />
                  <ChatOffers
                    offers={offers.map((offer) =>
                      offer.note
                        ? offer
                        : {
                            ...offer,
                            end: (
                              <Button
                                label="Join"
                                size="small"
                                onPress={() => say("Join")}
                              />
                            ),
                          },
                    )}
                  />
                </ChatCard>
                <Note>{`roles to join, ${state}`}</Note>
              </View>
            ))}
            {Object.entries(cardSentenceStates).map(([state, sentence]) => (
              <View key={state}>
                <ChatCard>
                  <CardType>Points</CardType>
                  <CardSentence {...sentence} />
                  <CardQuote text="Weekly meeting" />
                </ChatCard>
                <Note>{state}</Note>
              </View>
            ))}
            {Object.entries(cardTypeStates).map(([state, type]) => (
              <View key={state}>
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
                      <LinkButton
                        label="Review"
                        onPress={() => say("Review")}
                      />
                    </CardButtons>
                  ) : null}
                </ChatCard>
                <Note>{state}</Note>
              </View>
            ))}
            <View>
              <ChatCard>
                <CardType>Form</CardType>
                <CardTitle text="Formal RSVP" />
                <CardLine over="near">2 questions · Closes Thursday</CardLine>
                <CardDone>You answered</CardDone>
                <CardButtons>
                  <Button
                    label="Edit your answers"
                    size="small"
                    onPress={() => say("Edit your answers")}
                  />
                </CardButtons>
              </ChatCard>
              <Note>a form you answered</Note>
            </View>
            <View>
              <ChatCard stripe="amber">
                <CardType>Minutes</CardType>
                <CardTitle text="Chapter" />
                <CardFoot
                  end={<LinkButton label="Open" onPress={() => say("Open")} />}
                >
                  Sunday, November 29 · Chapter meeting
                </CardFoot>
              </ChatCard>
              <Note>minutes, in the color of their event&apos;s type</Note>
            </View>
            {Object.entries(cardThingStates).map(([state, { props: it }]) => (
              <View key={state}>
                <CardThing
                  {...it}
                  end={
                    it.read === "ok" ? (
                      <LinkButton label="Open" onPress={() => say("Open")} />
                    ) : null
                  }
                />
                <Note>{state}</Note>
              </View>
            ))}
            <View>
              <ChatCard flush>
                <CardHead symbol="qrCode" title="Sign-ups today" count={2} />
                <CardPart rows>
                  <Row
                    title="Jordan Hale"
                    meta="Sophomore"
                    track="Gallery row"
                    onOpen={() => say("Opens")}
                  />
                </CardPart>
                <CardPart>
                  <LinkButton
                    label="Show all"
                    onPress={() => say("Show all")}
                  />
                </CardPart>
              </ChatCard>
              <Note>a card of rows</Note>
            </View>
            {Object.entries(forwardedCardStates).map(([state, { props }]) => (
              <View key={state}>
                <ForwardedCard {...props}>
                  <Text style={styles.forwarded}>Formal tickets are live.</Text>
                </ForwardedCard>
                <Note>{state}</Note>
              </View>
            ))}
            {Object.entries(pinnedMessageStates).map(
              ([state, { props, unpins }]) => (
                <View key={state}>
                  <PinnedMessage
                    {...props}
                    onGo={() => toast({ line: "Go to the message" })}
                    onUnpin={
                      unpins ? () => toast({ line: "Unpinned" }) : undefined
                    }
                  >
                    <Text style={styles.forwarded}>
                      Formal tickets are live.
                    </Text>
                  </PinnedMessage>
                  <Note>{state}</Note>
                </View>
              ),
            )}
            {Object.entries(chatBackgroundStates).map(([state, background]) => (
              <View key={state}>
                <View style={styles.background}>
                  <ChatBackground background={background} />
                </View>
                <Note>{state}</Note>
              </View>
            ))}
            {Object.entries(scheduledCountStates).map(([state, props]) => (
              <View key={state}>
                <ScheduledCount
                  {...props}
                  onOpen={() => say("Scheduled messages")}
                />
                <Note>{state}</Note>
              </View>
            ))}
          </Stack>
        </AtInset>
      </Section>

      <Section title="In a message">
        <AtInset>
          <Stack>
            {Object.entries(replyQuoteStates).map(([state, { quote }]) => (
              <View key={state}>
                <ReplyLine
                  from={size.faceLarge / 2}
                  to={size.faceLarge + space[3]}
                  quote={quote}
                  onOpen={() => say("Goes to it")}
                />
                <ReplyBubble quote={quote} onOpen={() => say("Goes to it")} />
                <Note>{`a reply's quote, ${state}`}</Note>
              </View>
            ))}
            <View>
              <ReactionRow>
                {Object.entries(reactionChipStates).map(([state, chip]) => (
                  <ReactionChip
                    key={state}
                    {...chip}
                    onPress={() => say(state)}
                    onLongPress={() => say("Who reacted")}
                  />
                ))}
                <ReactionTotal
                  emoji=":pepe_laugh:"
                  count={2}
                  label="2 reacted with :pepe_laugh:"
                />
                <ReactionAdd
                  label="Add a reaction"
                  onPress={() => say("Opens the picker")}
                />
              </ReactionRow>
              <Note>reactions</Note>
            </View>
            {Object.entries(messagePhotoStates).map(([state, photo]) => (
              <View key={state}>
                <MessagePhoto {...photo} name={state} onOpen={() => say(state)}>
                  <SamplePicture />
                </MessagePhoto>
                <Note>{state}</Note>
              </View>
            ))}
            {Object.entries(messageUploadStates).map(([state, upload]) => {
              const going = { ...upload, onRetry: () => say("Tries again") };
              return (
                <View key={state}>
                  <MessagePhoto name={state} upload={going}>
                    <SamplePicture />
                  </MessagePhoto>
                  <MessageFile
                    name="Formal budget.xlsx"
                    size="48 KB"
                    upload={going}
                  />
                  <Note>{`a photo and a file ${state}`}</Note>
                </View>
              );
            })}
            {Object.entries(messageGifStates).map(([state, gif]) => (
              <View key={state}>
                <MessageGif {...gif} onToggle={() => say("Plays")}>
                  <SamplePicture />
                </MessageGif>
                <Note>{state}</Note>
              </View>
            ))}
            {Object.entries(messageFileStates).map(([state, file]) => (
              <View key={state}>
                <MessageFile {...file} onOpen={() => say("Opens it")} />
                <Note>{state}</Note>
              </View>
            ))}
            <View>
              <FilesFailed count={2} />
              <Note>files that couldn&apos;t be read</Note>
            </View>
            {Object.entries(linkCardStates).map(
              ([state, { props, picture }]) => (
                <View key={state}>
                  <LinkCard
                    {...props}
                    onOpen={() => say("Opens the link")}
                    picture={
                      picture === "none" ? undefined : picture === "there" ? (
                        <SamplePicture />
                      ) : null
                    }
                  />
                  <Note>{state}</Note>
                </View>
              ),
            )}
          </Stack>
        </AtInset>
      </Section>

      <Section title="Who sent it, and what it says">
        <AtInset>
          <Stack>
            {Object.entries(senderFaceStates).map(([state, face]) => (
              <View key={state}>
                <View style={styles.floats}>
                  <SenderFace {...face} onOpen={() => say("Opens them")} />
                </View>
                <Note>{state}</Note>
              </View>
            ))}
            {Object.entries(bylineStates).map(([state, byline]) => (
              <View key={state}>
                <Byline {...byline} onOpen={() => say("Opens them")} />
                <Note>{state}</Note>
              </View>
            ))}
            {Object.entries(messageWordsStates).map(([state, words]) => (
              <View key={state}>
                <MessageWords {...words}>
                  Practice moved to the lawn
                </MessageWords>
                <Note>{state}</Note>
              </View>
            ))}
            <View>
              <MessageWords
                lead={<LeadName name="Jordan Hale" time="4:12 PM" />}
              >
                Practice moved to the lawn
              </MessageWords>
              <Note>a name before the words</Note>
            </View>
            <View>
              <MessageWords>
                <MessageTitle level={1}>A heading</MessageTitle>
                {"\n"}
                <MessageTitle level={2}>A title</MessageTitle>
                {"\n"}
                <MessageTitle level={3}>A small title</MessageTitle>
                {"\n"}
                <MessageMention onOpen={() => say("Opens them")}>
                  @Maya Kim
                </MessageMention>
                {", see "}
                <MessageLink onOpen={() => say("Opens the link")}>
                  the plan
                </MessageLink>
                {" and "}
                <MessageCode>row 4</MessageCode>{" "}
                <MessageEmphasis bold>
                  before <MessageEmphasis italic>noon</MessageEmphasis>
                </MessageEmphasis>
              </MessageWords>
              <Note>what can stand in the words</Note>
            </View>
            {Object.entries(recordPillStates).map(([state, pill]) => (
              <View key={state}>
                <MessageWords>
                  <RecordPill
                    {...pill}
                    onOpen={pill.quiet ? undefined : () => say("Opens it")}
                  />
                </MessageWords>
                <Note>{state}</Note>
              </View>
            ))}
            {Object.entries(messageMarksStates).map(([state, marks]) => (
              <View key={state}>
                {marks.under ? (
                  <MessageMarks {...marks} />
                ) : (
                  <MessageWords>
                    Practice moved to the lawn
                    <MessageMarks {...marks} />
                  </MessageWords>
                )}
                <Note>{state}</Note>
              </View>
            ))}
            {Object.entries(bubbleStates).map(([state, bubble]) => (
              <View key={state}>
                <View style={styles.floats}>
                  <Bubble {...bubble}>
                    <MessageWords own={bubble.own}>
                      Practice moved to the lawn
                    </MessageWords>
                  </Bubble>
                </View>
                <Note>{`a bubble: ${state}`}</Note>
              </View>
            ))}
            {Object.entries(messageFrameStates).map(([state, frame]) => (
              <View key={state}>
                <MessageFrame {...frame}>
                  <MessageLead {...frame}>
                    {frame.startsRun ? <SenderFace name="Jordan Hale" /> : null}
                  </MessageLead>
                  <MessageWords quiet={frame.quiet}>
                    Practice moved to the lawn
                  </MessageWords>
                </MessageFrame>
                <Note>{`a row: ${state}`}</Note>
              </View>
            ))}
            {Object.entries(conversationSkeletonStates).map(
              ([state, loads]) => (
                <View key={state}>
                  <View style={styles.loads}>
                    <ConversationSkeleton {...loads} />
                  </View>
                  <Note>{`messages loading: ${state}`}</Note>
                </View>
              ),
            )}
            {Object.entries(noteBarStates).map(([state, note]) => (
              <View key={state}>
                <NoteBar {...note} />
                <Note>{`a note over the box: ${state}`}</Note>
              </View>
            ))}
            {PHONE_RECAPS.map(([state, recap]) => (
              <View key={state}>
                <RecapSample {...recap} />
                <Note>{`while you were away: ${state}`}</Note>
              </View>
            ))}
            <Recap {...recapStates["what mattered"]!}>
              <RecapLoading label="Loading what you missed" />
            </Recap>
            {Object.entries(foldLineStates).map(([state, line]) => (
              <View key={state}>
                <FoldLine {...line} />
                <Note>{`a line that folds: ${state}`}</Note>
              </View>
            ))}
            {Object.entries(noticeStripStates).map(([state, notice]) => (
              <View key={state}>
                <NoticeStrip
                  {...notice}
                  asks={
                    <Button
                      size="small"
                      variant="main"
                      label="Open"
                      onPress={() => {}}
                    />
                  }
                />
                <Note>{`a notice: ${state}`}</Note>
              </View>
            ))}
            {Object.entries(notificationStates).map(([state, item]) => (
              <View key={state}>
                <Notification
                  item={item}
                  crest={systemAvatar()}
                  onPress={() => {}}
                />
                <Note>{`a notification: ${state}`}</Note>
              </View>
            ))}
            {Object.entries(releaseLineStates).map(([state, change]) => (
              <View key={state}>
                <ReleaseLine {...change} />
                <Note>{`what's new: ${state}`}</Note>
              </View>
            ))}
            {Object.entries(conversationRowStates).map(([state, row]) => (
              <View key={state}>
                <ConversationRow {...row} onPress={() => {}} />
                <Note>{`a conversation: ${state}`}</Note>
              </View>
            ))}
            {Object.entries(threadRowStates).map(([state, row]) => (
              <View key={state}>
                <ThreadRow {...row} onPress={() => {}} />
                <Note>{`a thread's row: ${state}`}</Note>
              </View>
            ))}
            {Object.entries(foundMessageStates).map(([state, found]) => (
              <View key={state}>
                <FoundMessage {...found} onPress={() => {}} />
                <Note>{`a message found: ${state}`}</Note>
              </View>
            ))}
            {Object.entries(litStates).map(([state, found]) => (
              <View key={state}>
                <Line>
                  <LitWords {...found} />
                </Line>
                <Note>{`searched words: ${state}`}</Note>
              </View>
            ))}
          </Stack>
        </AtInset>
      </Section>

      <Section title="A channel's facts, and a role's color">
        <Group>
          {Object.entries(channelFactStates).map(([state, fact]) => (
            <ChannelFact key={state} {...fact}>
              {fact.answer === "control" ? <PaperChip word="Yes" /> : null}
            </ChannelFact>
          ))}
          {Object.entries(roleDotStates).map(([state, dot]) => (
            <Row
              key={state}
              size="base"
              lead={<RoleDot {...dot} />}
              title={state}
            />
          ))}
        </Group>
      </Section>

      <Marks />
      <Intelligence />
      <Start />
      <Photos />

      <Section title="Round a message">
        <AtInset>
          <Stack>
            {Object.entries(messageLineStates).map(([state, { props: it }]) => (
              <View key={state}>
                <MessageLine {...it} />
                <Note>{state}</Note>
              </View>
            ))}
            {Object.entries(threadSummaryStates).map(([state, thread]) => (
              <View key={state}>
                <ThreadSummary
                  {...thread}
                  onPress={() => say("Opens the thread")}
                />
                <Note>{`a thread, ${state}`}</Note>
              </View>
            ))}
            {Object.entries(readMarkStates).map(([state, mark]) => (
              <View key={state}>
                <ReadLine {...mark} />
                <Note>{`a direct message, ${state}`}</Note>
              </View>
            ))}
            {Object.entries(messageNoticeStates).map(
              ([state, { props: it }]) => (
                <View key={state}>
                  <View style={styles.floats}>
                    <MessageNotice {...it} />
                  </View>
                  <Note>{state}</Note>
                </View>
              ),
            )}
            {Object.entries(newPillStates).map(([state, pill]) => (
              <View key={state}>
                <View style={styles.floats}>
                  <NewPill
                    {...pill}
                    onJump={() => say("Goes to it")}
                    onMarkRead={() => say("Marked read")}
                  />
                </View>
                <Note>{`new messages: ${state}`}</Note>
              </View>
            ))}
            {Object.entries(unreadPillStates).map(([state, pill]) => (
              <View key={state}>
                <View style={styles.floats}>
                  <UnreadPill {...pill} onPress={() => say("Goes to it")} />
                </View>
                <Note>{`an unread channel: ${state}`}</Note>
              </View>
            ))}
            {Object.entries(movedInStates).map(([state, member]) => (
              <View key={state}>
                <MovedInTile {...member} />
                <Note>{state}</Note>
              </View>
            ))}
          </Stack>
        </AtInset>
        <Stack>
          {Object.entries(typingRowStates).map(([state, { props: it }]) => (
            <View key={state}>
              <TypingRow {...it} />
              <Note>{`typing: ${state}`}</Note>
            </View>
          ))}
          {Object.entries(dayLineStates).map(([state, label]) => (
            <View key={state}>
              <DayLine label={label} />
              <View style={styles.floats}>
                <DayFloat label={label} />
              </View>
              <Note>{state}</Note>
            </View>
          ))}
          <View>
            <NewLine />
            <Note>where what is new starts</Note>
          </View>
        </Stack>
      </Section>

      <Section title="In the message box">
        <AtInset>
          <Stack>
            {Object.entries(composerQuoteStates).map(([state, { props }]) => (
              <View key={state}>
                <ComposerQuote {...props} onRemove={() => say(state)} />
                <Note>{state}</Note>
              </View>
            ))}
            {Object.entries(waitingCardStates).map(([state, { props }]) => (
              <View key={state}>
                <WaitingCard
                  {...props}
                  popKey={state}
                  onEdit={() => say("Opens its form")}
                  onRemove={() => say("Taken off")}
                />
                <Note>{state}</Note>
              </View>
            ))}
            {Object.entries(waitingGifStates).map(([state, gif]) => (
              <View key={state}>
                <WaitingGif
                  {...gif}
                  popKey={state}
                  onChange={() => say("Picks another")}
                  onRemove={() => say("Taken off")}
                >
                  <Image
                    source={{ uri: gif.picture.url }}
                    style={StyleSheet.absoluteFill}
                    accessible={false}
                  />
                </WaitingGif>
                <Note>{state}</Note>
              </View>
            ))}
            {Object.entries(waitingUploadStates).map(
              ([state, { upload, retries }]) => (
                <View key={state}>
                  <UploadTiles
                    uploads={[upload]}
                    onRemove={() => say("Taken off")}
                    onRetry={retries ? () => say("Tries again") : undefined}
                  />
                  <Note>{state}</Note>
                </View>
              ),
            )}
            {Object.entries(heldLineStates).map(([state, { props }]) => (
              <View key={state}>
                <HeldLine {...props} />
                <Note>{state}</Note>
              </View>
            ))}
          </Stack>
        </AtInset>
      </Section>

      <Section title="A request between chapters">
        <Requests />
      </Section>

      <Groups say={say} />

      <Section title="Let people find me">
        <Stack>
          {Object.entries(findableStates).map(([state, findable]) => (
            <View key={state}>
              <FindableSection {...findable} />
              <Note>{state}</Note>
            </View>
          ))}
        </Stack>
      </Section>

      <Section title="Bullet box">
        <AtInset>
          <BulletBox
            value={bullets}
            onChange={setBullets}
            label="In short"
            placeholder="A line every member reads first"
          />
        </AtInset>
        <Note>
          Return starts a bullet; Backspace at the start of a line joins it up
        </Note>
      </Section>

      <Section title="A form's title">
        <AtInset>
          <Stack>
            {Object.entries(formTitleStates).map(([name, state]) => (
              <View key={name}>
                <FormTitle {...state} onChange={() => undefined} />
                <Note>{name}</Note>
              </View>
            ))}
          </Stack>
        </AtInset>
      </Section>

      <Section title="Typed rows">
        <Group>
          {Object.entries(typeRowStates).map(([name, state]) => (
            <TypeRow key={name} {...state} onChange={() => undefined} />
          ))}
          <TypeRow
            long
            title="Details"
            value="Bring cleats and a dark shirt. We leave from the front steps."
            onChange={() => undefined}
          />
        </Group>
      </Section>

      <Section title="A day and a time">
        <AtInset>
          <Stack>
            {Object.entries(dayAndTimeStates).map(([name, state]) => (
              <DayAndTime
                key={name}
                {...state}
                onDate={() => undefined}
                onTime={() => undefined}
              />
            ))}
          </Stack>
        </AtInset>
      </Section>

      <Section title="Number">
        <Group>
          <Row
            size="base"
            wrap
            title="Needs follow-up after"
            meta="Days without a logged contact"
            trailing={
              <NumberField
                label="Needs follow-up after"
                unit="days"
                max={60}
                value={days}
                onChange={setDays}
              />
            }
          />
        </Group>
      </Section>

      <Section title="Search">
        <Stack>
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder="Find a name"
          />
          <SearchField value="chapter" onChange={() => undefined} />
        </Stack>
      </Section>

      <Section title="Pickers">
        <Line>
          <Picker
            label="Sort by"
            value={sort}
            onChange={setSort}
            options={[
              { value: "name", label: "Name" },
              { value: "office", label: "Office" },
              { value: "class", label: "Pledge class" },
              { value: "points", label: "Most points" },
              { value: "hours", label: "Most service hours" },
            ]}
          />
          <Picker
            label="Role"
            placeholder="Add a role"
            value={role}
            onChange={setRole}
            options={ROLES.map((each) => ({ value: each, label: each }))}
          />
        </Line>
        <Note>Past eight choices the list gets a search line</Note>
        <Line>
          <MultiPicker
            label="Who votes"
            shown={voters.length === 1 ? voters[0]! : `${voters.length} roles`}
            picked={(role) => voters.includes(role)}
            onToggle={(role) =>
              setVoters((before) =>
                before.includes(role)
                  ? before.filter((each) => each !== role)
                  : [...before, role],
              )
            }
            options={VOTERS.map(({ role, people }) => ({
              value: role,
              label: role,
              count: people,
              spoken: `${role}, ${people} people`,
              held:
                voters.length === 1 && voters[0] === role
                  ? "One role has to vote"
                  : undefined,
            }))}
          />
        </Line>
        <Note>Several at once: it stays open, and the last one is held</Note>
        <Note>Small (32), inside a row</Note>
        <Group>
          <Row
            size="base"
            title="Clear after"
            trailing={
              <Picker
                size="small"
                label="Clear after"
                value="today"
                onChange={() => undefined}
                options={[
                  { value: "today", label: "Today" },
                  { value: "week", label: "This week" },
                  { value: "never", label: "Never" },
                ]}
              />
            }
          />
        </Group>
      </Section>

      <Section title="Date and time">
        <Line>
          <DateField label="Date" value={day} onChange={setDay} />
          <DateField
            label="Due"
            placeholder="Add a date"
            value={due}
            onChange={setDue}
          />
        </Line>
        <Line>
          <TimeField label="Starts" value={starts} onChange={setStarts} />
          <TimeField
            label="Ends"
            placeholder="Add a time"
            anchor={starts ?? undefined}
            value={ends}
            onChange={setEnds}
          />
        </Line>
        <Field label="Ends" error="Pick a date after the start">
          <DateField value={endDay} onChange={setEndDay} />
        </Field>
        <Field label="Ends at" error="Pick a time after the start">
          <TimeField value={endAt} onChange={setEndAt} />
        </Field>
        <Note>In a Field, its label names them and its error marks them</Note>
      </Section>

      <Section title="Choice">
        <Line>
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
        </Line>
        <Group>
          <Row
            size="base"
            title="Ben Carver"
            trailing={
              <Choice
                size="small"
                label="Ben Carver"
                value={mark}
                onChange={setMark}
                options={[
                  { value: "here", label: "Here", tone: "ok" },
                  { value: "late", label: "Late", tone: "warn" },
                  { value: "excused", label: "Excused" },
                ]}
              />
            }
          />
        </Group>
      </Section>

      <Section title="Answer pills">
        <Line>
          <AnswerPills
            label="Your vote on Maya Kim"
            track="gallery: answer"
            size="stage"
            options={ANSWERS.map((each) => ({
              ...each,
              picked: each.answer === answer,
            }))}
            onPick={setAnswer}
          />
        </Line>
      </Section>

      <Section title="Radio rows">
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
      </Section>

      <Section title="Switch">
        <Group>
          <Row
            size="base"
            title="Pinned to the top of your list"
            trailing={
              <Switch
                label="Pinned to the top of your list"
                checked={pinnedToTop}
                onCheckedChange={setPinnedToTop}
              />
            }
          />
          <Row
            size="base"
            title="Held until it is known"
            trailing={
              <Switch
                label="Held until it is known"
                checked={false}
                disabled
                onCheckedChange={() => undefined}
              />
            }
          />
          <Row
            size="base"
            title="Your role can't change it"
            trailing={
              <Switch
                label="Your role can't change it"
                checked
                locked="Locked for your role"
                onCheckedChange={() => undefined}
              />
            }
          />
          <Row
            size="base"
            title="A value you can't change"
            trailing={
              <LockedValue why="Your rank or higher">Founders</LockedValue>
            }
          />
        </Group>
        <ViewOnly why="Locked for your role" />
        <Note>Saves the moment it is pressed; on is in the chapter colour</Note>
      </Section>

      <Section title="What the system draws">
        <Stack>
          <TextArea defaultValue="Hold on these words to select them, or tap to place the caret." />
        </Stack>
        <Note>
          {
            "The keyboard is dark on iPhone, and the caret and handles take the chapter's colour"
          }
        </Note>
        <Note>
          Scroll this screen: the indicator is light on the dark ground
        </Note>
      </Section>
      {guard.dialog}
    </>
  );
}

const PLACES: readonly BarPlace[] = [
  { key: "chat", label: "Chat", symbol: "chat" },
  { key: "calendar", label: "Calendar", symbol: "calendar" },
  { key: "messages", label: "Messages", symbol: "messages" },
  {
    key: "profile",
    label: "Profile",
    symbol: "profile",
    glyph: <Face name="Maya Kim" tint={tintOf(3)} size="small" />,
  },
];

/** Headers, the menu, the sheet, the dialog, the toast and the bar. */
export function Layers({ say }: { say: Say }) {
  const [tab, setTab] = useState("chat");
  const [folded, setFolded] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [asking, setAsking] = useState(false);
  const stage = useFloatingBarRoom(true);
  const messageMenu: MenuEntry[] = [
    { label: "Reply", icon: "reply", onSelect: () => say("Reply") },
    { label: "Copy text", icon: "copy", onSelect: () => say("Copy text") },
    {
      label: "Open in Google Drive",
      icon: "link",
      opens: true,
      onSelect: () => say("Open in Google Drive"),
    },
    {
      label: "Pin for the chapter",
      icon: "pin",
      checked: true,
      onSelect: () => say("Pin for the chapter"),
    },
    {
      label: "Remind me",
      icon: "remind",
      detail: "Only you see this",
      onSelect: () => say("Remind me"),
    },
    {
      label: "Forward",
      icon: "forward",
      disabled: true,
      onSelect: () => say("Forward"),
    },
    {
      label: "Delete",
      icon: "delete",
      danger: true,
      onSelect: () => say("Delete"),
    },
    "separator",
    { label: "Report", icon: "report", onSelect: () => say("Report") },
  ];
  const file = (
    <View style={styles.fileHead}>
      <Face
        name="How to Order Letters"
        shape="thing"
        symbol="minutes"
        size="medium"
      />
      <View style={styles.fileWords}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          How to Order Letters
        </Text>
        <Text style={styles.rowMeta} numberOfLines={1}>
          PDF · From Google Drive
        </Text>
      </View>
    </View>
  );
  const filters = useSampleFilters();
  return (
    <>
      <Section title="Headers">
        <View style={styles.pane}>
          <Header
            title="Calendar"
            view={
              <ViewWord
                label="Calendar views"
                views={[
                  { value: "schedule", label: "Schedule" },
                  { value: "month", label: "Month" },
                  { value: "tasks", label: "Tasks", count: 5 },
                ]}
                value="schedule"
                onChange={() => undefined}
                filter={filters}
              />
            }
          />
          <View style={styles.rule} />
          <Header thing="this event" more={messageMenu.slice(0, 3)} />
          <View style={styles.rule} />
          <Header
            title="Northfield"
            onTitle={() => say("The chapter's page")}
            titleLabel="Northfield, the chapter's page"
          />
        </View>
      </Section>

      <Section title="Menu">
        <Note>
          Every way its rows read, its tiles, its line and its heading
        </Note>
        <AtInset>
          <View {...floatPanel()}>
            <MenuTiles>
              <MenuTile icon="reply" word="Reply" />
              <MenuTile icon="copy" word="Copy" />
              <MenuTile icon="delete" word="Delete" danger />
            </MenuTiles>
            <MenuLine />
            <MenuHeading>Heading</MenuHeading>
            {Object.entries(menuRowStates).map(([state, { props }]) => (
              <Pressable key={state} accessible={false} {...menuRow(props)}>
                <MenuRowBody {...props} />
              </Pressable>
            ))}
            {Object.entries(optionStates).map(([state, { props }]) => (
              <Pressable key={state} accessible={false} {...menuRow(props)}>
                <OptionBody {...props} />
              </Pressable>
            ))}
          </View>
        </AtInset>
        {Object.entries(suggestListStates).map(([state, { label, rows }]) => (
          <View key={state}>
            <Note>{`As you type: ${state}`}</Note>
            <SuggestList
              label={label}
              rows={rows}
              onPick={() => say("Picked")}
            />
          </View>
        ))}
        <Note>The emoji picker: lines, tones and sections</Note>
        <View>
          <EmojiSectionName>Smileys & emotion</EmojiSectionName>
          {Object.entries(emojiLineStates).map(([state, emojis]) => (
            <EmojiLine
              key={state}
              emojis={emojis}
              columns={EMOJI_COLUMNS}
              nameOf={(emoji) => emoji}
              onPick={() => say("Picked")}
            />
          ))}
          {Object.entries(skinToneStates).map(([state, { tone, open }]) => (
            <View key={state}>
              <SkinToneButton
                tone={tone}
                open={open}
                onPress={() => say("Skin tones")}
              />
              {open ? (
                <SkinTones tone={tone} onPick={() => say("Picked")} />
              ) : null}
            </View>
          ))}
          {Object.entries(emojiSectionsStates).map(([state, { at }]) => (
            <EmojiSections
              key={state}
              sections={EMOJI_SECTIONS}
              at={at}
              onJump={() => say("Jumped")}
            />
          ))}
        </View>
        <View style={styles.none}>
          <NoEmoji />
        </View>
        <Note>GIFs: a tap sends, a press and hold keeps one</Note>
        <AtInset>
          {Object.entries(gifGridStates).map(
            ([state, { starred, ...grid }]) => (
              <GifGrid
                key={state}
                {...grid}
                width={size.photo}
                autoplay
                isStarred={(id) => starred.includes(id)}
                onStar={() => say("Kept")}
                onPick={() => say("Sent")}
              />
            ),
          )}
          <GifPlaces />
        </AtInset>
        <Note>The same rows from the More button and from a long press</Note>
        <View style={styles.pane}>
          <LongPress
            label="Chapter is Sunday at 6:48"
            entries={messageMenu}
            onPress={() => say("Opened the message")}
            style={styles.row}
          >
            <View style={styles.fileWords}>
              <Text style={styles.rowTitle}>Chapter is Sunday at 6:48</Text>
              <Text style={styles.rowMeta}>Press and hold for the menu</Text>
            </View>
            <MoreMenu
              size="small"
              label={moreLabel("this message")}
              entries={messageMenu}
            />
          </LongPress>
          <View style={styles.rule} />
          <LongPress
            label="How to Order Letters"
            entries={messageMenu}
            onPress={() => say("Opened the file")}
            style={styles.row}
          >
            {file}
          </LongPress>
        </View>
      </Section>

      <Section title="Sheet, dialog and toast">
        <Line>
          <Button label="Open a sheet" onPress={() => setSheet(true)} />
          <Button label="Ask a question" onPress={() => setAsking(true)} />
          <Button
            label="Delete a file"
            onPress={() =>
              toast({
                line: "Deleted",
                action: {
                  label: TOAST_UNDO_WORD,
                  onAction: () => say("Brought it back"),
                },
              })
            }
          />
          <Button
            label="Move a file"
            onPress={() => toast({ line: "Moved to Minutes" })}
          />
        </Line>
      </Section>

      <Section title="The bar">
        <Line>
          <Button
            label="Fold the bar"
            onPress={() => setFolded((before) => !before)}
          />
        </Line>
        <View style={[styles.stage, { height: stage }]}>
          <Bar
            line={{
              words: ["Ask Frapp Intelligence", "Ask"],
              label: "Ask or search",
              onPress: () => say("Ask or search"),
            }}
            main={{
              label: "New event",
              symbol: "addToCalendar",
              onPress: () => say("New event"),
            }}
            places={PLACES}
            current={tab}
            onPlace={setTab}
            folded={folded}
            onUnfold={() => setFolded(false)}
          />
        </View>
      </Section>

      <Sheet
        open={sheet}
        onClose={() => setSheet(false)}
        title="How to Order Letters"
      >
        {file}
      </Sheet>
      <Dialog
        open={asking}
        onClose={() => setAsking(false)}
        title="Remove Sam Example from Test Chapter?"
        line="They lose their roles and their place in every channel."
        actions={
          <>
            <Button label="Keep them" onPress={() => setAsking(false)} />
            <Button
              variant="danger"
              label="Remove"
              onPress={() => {
                setAsking(false);
                say("Removed");
              }}
            />
          </>
        }
      />
    </>
  );
}

const ASKER = "Kai Reyes";

function Requests() {
  const [declining, setDeclining] = useState(false);
  const close = () => setDeclining(false);
  const answers = (unmet: string | null, pending = false) => ({
    accept: {
      label: BETWEEN_WORDS.accept,
      spoken: BETWEEN_WORDS.aboutRequest(BETWEEN_WORDS.accept, ASKER),
      pending,
      unmet,
      press: () => undefined,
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
    <>
      <RequestsRow
        row={{
          title: BETWEEN_WORDS.requests,
          count: "2",
          spoken: BETWEEN_WORDS.requestsCounted("2"),
          faces: PEOPLE.slice(0, 2).map(({ name }) => ({
            id: name,
            name,
            face: { src: null, tint: null },
          })),
        }}
        onOpen={() => undefined}
      />
      <Note>Over Messages, while any waits</Note>
      <RequestAnswers {...answers(null)} />
      <Note>Under one they were sent, where the message box will be</Note>
      <RequestAnswers {...answers(null, true)} />
      <Note>While Accept is on its way</Note>
      <RequestAnswers {...answers(BETWEEN_WORDS.stoppedShort)} />
      <Note>For someone Frapp stopped</Note>
      <ComposerRefusal line={BETWEEN_WORDS.requestSent(ASKER)} />
      <Note>Under one they sent</Note>
      <DeclineDialog
        declining={{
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
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  none: { height: size.rowLarge },
  // What floats is as wide as its words.
  loads: { height: size.ticketNext },
  floats: { alignItems: "flex-start" },
  loading: { gap: space[2.5] },
  forwarded: { ...text("body"), color: color.text },
  background: {
    height: size.photo,
    borderRadius: radius.control,
    overflow: "hidden",
  },
  glassRow: {
    flexDirection: "row",
    gap: space[2],
    paddingHorizontal: size.screenInset,
  },
  ticket: { gap: space[1] },
  wholeCode: { height: size.notificationsTall, gap: space[1] },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  glassCell: { flex: 1, gap: space[1] },
  glassSample: {
    height: size.floatingBar,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  cellTitle: { ...text("meta", "semibold"), color: color.text },
  cellMeta: { ...text("small"), color: color.textMuted },
  count: {
    ...text("small", "bold"),
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
  pane: {
    marginHorizontal: size.screenInset,
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.pane,
    overflow: "hidden",
  },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: color.line },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.rowLarge,
    paddingHorizontal: size.controlInset,
    paddingVertical: space[2.5],
  },
  rowTitle: { ...text("bodyLarge", "semibold"), color: color.text },
  rowMeta: { ...text("meta"), color: color.textMuted },
  fileHead: { flexDirection: "row", alignItems: "center", gap: space[3] },
  fileWords: { flex: 1 },
  stage: {
    marginHorizontal: size.screenInset,
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.line,
    overflow: "hidden",
  },
});

/** Those at the size of web's sidebar are only drawn there. */
const PHONE_RECAPS = Object.entries(recapStates).filter(
  ([, recap]) => !recap.small,
);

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
