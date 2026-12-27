"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { anyFilterRow, filtersOn } from "@repo/hooks/filter-rows";
import { moreLabel, STATUS_SYMBOLS } from "@repo/validation";
import { addingStates } from "@repo/ui/states/adding";
import { chipStates } from "@repo/ui/states/chip";
import { classCardStates } from "@repo/ui/states/class-card";
import { codeCardStates } from "@repo/ui/states/code-card";
import { codeStageStates } from "@repo/ui/states/code-stage";
import { dayTicketStates, openedDayStates } from "@repo/ui/states/day-ticket";
import { decisionStates } from "@repo/ui/states/decision";
import { eventTicketStates } from "@repo/ui/states/event-ticket";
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
import { ChatCard } from "@repo/ui/web/chat-card";
import { ClassCard } from "@repo/ui/web/class-card";
import { CodeCard } from "@repo/ui/web/code-card";
import { CodeStage } from "@repo/ui/web/code-stage";
import { DayTicket, OpenedDay } from "@repo/ui/web/day-ticket";
import { Decision } from "@repo/ui/web/decision";
import { EventTicket } from "@repo/ui/web/event-ticket";
import { FileTile } from "@repo/ui/web/file-tile";
import { DensityPicture } from "@repo/ui/web/density-picture";
import type { ShapeSetName } from "@repo/theme/tokens";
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
import { Ticket } from "@repo/ui/web/ticket";
import { Wall, WallDay, WallWeek } from "@repo/ui/web/wall";
import { AnswerPills } from "../ui/answer-pills";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Chip } from "@repo/ui/web/chip";
import { Emoji, EmojiText } from "@repo/ui/web/emoji";
import { Dialog } from "../ui/dialog";
import { Face } from "../ui/face";
import { FactRow, Facts } from "../ui/fact-row";
import { CardLine, CardLink, CardTitle, CardType } from "../ui/message-card";
import { Glass } from "../ui/glass";
import { Symbol } from "@repo/ui/web/symbol";
import { Viewer, ViewerClose } from "../ui/viewer";
import { CopyButton } from "../ui/copy-button";
import { IconButton, IconLink } from "../ui/icon-button";
import { ContextMenu, Menu, MoreMenu, type MenuEntry } from "../ui/menu";
import { FilterButton, NewButton, PaneHeader } from "../ui/pane-header";
import { ActiveFilterChips, FilterRowsBody } from "../ui/active-filter-chips";
import { Popover } from "../ui/popover";
import { Group, RadioGroup, RadioPicture, RadioRow, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { AddLine, Sortable, type SortableRow } from "../ui/sortable";
import { Choice, Tabs, ViewSwitch } from "../ui/segments";
import {
  EmptyLine,
  ErrorCard,
  Skeleton,
  SkeletonLine,
  SkeletonRow,
} from "../ui/states";
import { ProgressBar } from "@repo/ui/web/progress";
import { lockedStates } from "@repo/ui/states/locked";
import { wordMarkStates } from "@repo/ui/states/word-mark";
import { StatusSymbol, WordMark } from "@repo/ui/web/word-mark";
import { StatusGlyph } from "@repo/ui/web/status";
import { Switch } from "@repo/ui/web/switch";
import { Picker } from "../ui/picker";
import { Plate, PlatePicks, PlateRow, PlateTile } from "../ui/plate";
import { LockedValue, ViewOnly } from "@repo/ui/web/locked";
import { errorToast, toast } from "../ui/toast";
import { DraftRestored, useUnsavedGuard } from "../ui/unsaved-guard";
import { CONTRAST_EXEMPT, CONTRAST_PAIRS, pairRatio } from "./contrast-pairs";
import { LONG_META, LONG_NAME, PEOPLE, Sample, Samples } from "./gallery-kit";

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
const REFUSED = Object.assign(new Error("Forbidden"), { status: 403 });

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
      <Sample label="main">
        <Button variant="main">Create event</Button>
        <Button variant="main" size="small">
          Confirm
        </Button>
      </Sample>
      <Sample label="accent, what Frapp Intelligence offers to make">
        <Button variant="accent">Create task</Button>
        <Button variant="accent" unmet="Name needed">
          Create task
        </Button>
      </Sample>
      <Sample label="quiet">
        <Button>Cancel</Button>
        <Button size="small">Send back</Button>
      </Sample>
      <Sample label="stage, what a page asks, side by side">
        <Button size="stage">Vote again</Button>
        <Button size="stage" variant="accent">
          Next person
        </Button>
      </Sample>
      <Sample label="danger, only in the dialog that asked">
        <Button variant="danger">Delete</Button>
        <Button variant="danger" size="small">
          Remove
        </Button>
      </Sample>
      <Sample label="quietDanger">
        <Button variant="quietDanger" size="small">
          Discard
        </Button>
      </Sample>
      <Sample label="pending: press it">
        <Button
          variant="main"
          pending={pending}
          onClick={() => {
            setPending(true);
            window.setTimeout(() => setPending(false), 1600);
          }}
        >
          Save
        </Button>
      </Sample>
      <Sample label="Greyed main action: hover or focus for the reason">
        <Button variant="main" unmet="Add a title first">
          Create event
        </Button>
        <Button variant="main" size="small" unmet="Proof link needed">
          Mark done
        </Button>
      </Sample>
      <Sample label="LinkButton: the lesser way, quiet, and greyed with a reason">
        <LinkButton>Add people</LinkButton>
        <LinkButton tone="quiet">Enter a result</LinkButton>
        <LinkButton tone="quiet" unmet="You're offline">
          Enter a result
        </LinkButton>
      </Sample>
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
      <Sample label="base, with its hover word">
        <IconButton label="Search">
          <Symbol name="search" />
        </IconButton>
        <IconButton label="Notifications">
          <Symbol name="notifications" />
        </IconButton>
        <IconButton label="Close">
          <Symbol name="close" />
        </IconButton>
      </Sample>
      <Sample label="small">
        <IconButton size="small" label="Edit">
          <Symbol name="edit" />
        </IconButton>
      </Sample>
      <Sample label="held: press to turn off">
        <IconButton label="Pinned" aria-pressed={on} onClick={() => setOn(!on)}>
          <Symbol name="pin" />
        </IconButton>
      </Sample>
      <Sample label="disabled">
        <IconButton label="Download" disabled>
          <Symbol name="download" />
        </IconButton>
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
          label="Download"
          href="data:text/plain,Northfield"
          download="northfield.txt"
        >
          <Symbol name="download" />
        </IconLink>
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
            onClick={() => setPeople(["Jordan Ellis", "Tess Vaughn"])}
          >
            Add people
          </LinkButton>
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

function MessageCards() {
  return (
    <Samples>
      <Sample label="an event: its type's stripe">
        <ChatCard stripe="sky">
          <CardType>Event · Brotherhood</CardType>
          <CardTitle text="Power Point Night" />
          <CardLine>
            Friday · 8:00 – 10:00 PM · Chapter house · 5 points
          </CardLine>
          <div className="fr:mt-2.5 fr:flex fr:justify-end">
            <CardLink href="#">Open event</CardLink>
          </div>
        </ChatCard>
      </Sample>
      <Sample label="a type with no colour, and no stripe at all">
        <ChatCard stripe="plain">
          <CardType>Event</CardType>
          <CardTitle text="Chapter meeting" />
        </ChatCard>
        <ChatCard>
          <CardType>Task · To do</CardType>
          <CardTitle text={`Wash the kitchen rags ${PARTY}`} />
          <CardLine>For you · Due Saturday · 5 points</CardLine>
        </ChatCard>
      </Sample>
    </Samples>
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
    <IconButton surface="card" label="Close" onClick={noop}>
      <Symbol name="close" />
    </IconButton>
  );
}

const ticketMenu: MenuEntry[] = [
  { label: "Edit", icon: <Symbol name="edit" />, onSelect: noop },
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
                  <IconButton label="Close" onClick={noop}>
                    <Symbol name="close" />
                  </IconButton>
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
            mark="Only you see this"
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
      <Sample label="a person: small, base, medium, large">
        <Face name="Elias Brandt" size="small" tint={PEOPLE[0].tint} />
        <Face name="Devin Okafor" tint={PEOPLE[1].tint} />
        <Face name="Sam Whitlock" size="medium" tint={PEOPLE[2].tint} />
        <Face name="Tess Vaughn" size="large" tint={PEOPLE[3].tint} />
      </Sample>
      <Sample label="the six tints">
        {PEOPLE.map((person) => (
          <Face
            key={person.name}
            name={person.name}
            size="medium"
            tint={person.tint}
          />
        ))}
      </Sample>
      <Sample label="a thing or a place">
        <Face name="Minutes" shape="thing" size="medium">
          <Symbol name="folder" />
        </Face>
        <Face name="Bylaws" shape="thing" size="medium">
          <Symbol name="document" />
        </Face>
        <Face name="announcements" shape="thing" size="medium">
          <Symbol name="channel" />
        </Face>
      </Sample>
      <Sample label="away: the fill fades, the letters stay readable, the word is read out">
        <Face name="Maya Kim" size="medium" tint={PEOPLE[5].tint} away="Idle" />
        <Face
          name="Tess Vaughn"
          size="medium"
          tint={PEOPLE[1].tint}
          away="Offline"
        />
        <Face name="Elias Brandt" size="medium" away="Do Not Disturb" />
      </Sample>
      <Sample label="not loaded yet">
        <Face name={null} size="medium" />
        <Face name={null} size="medium" shape="thing" />
      </Sample>
      <Sample label="a notification: the kind's badge on a face, a notice as a round tile">
        <Face name="Maya Kim" size="medium" tint={PEOPLE[5].tint} badge="@" />
        <Face
          name="Tess Vaughn"
          size="medium"
          tint={PEOPLE[1].tint}
          badge={<Symbol name="messages" size="badge" />}
        />
        <Face
          name="Sam Whitlock"
          size="medium"
          tint={PEOPLE[2].tint}
          badge={<Symbol name="announcement" size="badge" />}
        />
        <Face name="Chapter" shape="notice" size="medium">
          <Symbol name="calendar" />
        </Face>
      </Sample>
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
    { label: "Open", icon: <Symbol name="expandPane" />, onSelect: noop },
    { label: "Download", icon: <Symbol name="download" />, onSelect: noop },
    {
      label: "Copy link",
      icon: <Symbol name="link" />,
      onSelect: () => toast({ line: "Link copied" }),
    },
    "separator",
    { label: "Rename", icon: <Symbol name="edit" />, onSelect: noop },
    {
      label: "Pin for the chapter",
      icon: <Symbol name="pin" />,
      onSelect: noop,
    },
    { label: "Who can see", icon: <Symbol name="people" />, onSelect: noop },
    "separator",
    {
      label: "Delete",
      icon: <Symbol name="delete" />,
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
          <Button size="small" onClick={() => setDeleting(null)}>
            Cancel
          </Button>
          <Button
            size="small"
            variant="danger"
            onClick={() => {
              setDeleting(null);
              toast({
                line: "Deleted",
                action: { label: "Undo", onAction: noop },
              });
            }}
          >
            Delete
          </Button>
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
                    <Face name={name} shape="thing" size="base">
                      <Symbol name="document" />
                    </Face>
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
      <Sample stack label="emphasis: unread is white and bold, read is grey">
        <Group>
          <Row
            size="compact"
            lead={
              <Symbol
                name="channel"
                size="small"
                className="fr:text-text-faint"
              />
            }
            title="announcements"
            emphasis="unread"
            onOpen={noop}
          />
          <Row
            size="compact"
            lead={
              <Symbol
                name="channel"
                size="small"
                className="fr:text-text-faint"
              />
            }
            title="everyone"
            emphasis="read"
            onOpen={noop}
          />
          <Row
            size="compact"
            lead={
              <Symbol
                name="channel"
                size="small"
                className="fr:text-text-faint"
              />
            }
            title="brotherhood"
            emphasis="read"
            onOpen={noop}
          />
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
        icon: <Symbol name="indent" />,
        onSelect: () => setNested((keys) => [...keys, row.key]),
        disabled: index === 0 || nested.includes(row.key),
      },
      "separator",
      {
        label: "Remove",
        icon: <Symbol name="delete" />,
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
      <Sample stack label="a title, a count, one action">
        <SectionHeader
          title="People"
          count="4 people · 1 done · 2 waiting on you"
          action={<LinkButton>Add people</LinkButton>}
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
              content: <EmptyLine>Sophomore from Rochester.</EmptyLine>,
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
              content: <EmptyLine>No service logged yet.</EmptyLine>,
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
              content: <EmptyLine>Tess Vaughn, Jordan Ellis</EmptyLine>,
            },
            {
              value: "no",
              label: "No 1",
              content: <EmptyLine>Maya Kim</EmptyLine>,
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
      icon: <Symbol name="people" />,
      checked: sort === "name",
      onSelect: () => setSort("name"),
    },
    {
      label: "Newest first",
      icon: <Symbol name="calendar" />,
      checked: sort === "new",
      onSelect: () => setSort("new"),
    },
    "separator",
    {
      label: "Open in Google Drive",
      icon: <Symbol name="folder" />,
      trailing: <Symbol name="opens" />,
      onSelect: noop,
    },
    {
      label: "Copy link",
      icon: <Symbol name="link" />,
      detail: "Anyone in Northfield can open it",
      onSelect: noop,
    },
    {
      label: "Move",
      icon: <Symbol name="folder" />,
      disabled: true,
      onSelect: noop,
    },
  ];
  return (
    <Samples>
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
          trigger={<Button size="small">Sorted by name</Button>}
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
                  <Face name="Spring budget" shape="thing">
                    <Symbol name="document" />
                  </Face>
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
      <Sample label="Viewer: one thing opened large over the whole window. Escape, the close or a press anywhere off it closes it; photos open in MediaViewer, built on it.">
        <Button size="small" onClick={() => setOpen(true)}>
          Open a viewer
        </Button>
        <Viewer open={open} onClose={() => setOpen(false)} label="A photo">
          <div className="fr:flex fr:shrink-0 fr:justify-end fr:pt-3.5 fr:pr-3.5">
            <ViewerClose asChild>
              <IconButton label="Close">
                <Symbol name="close" />
              </IconButton>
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
        <Button size="small" onClick={() => setAsk(true)}>
          Change which events?
        </Button>
        <Dialog
          open={ask}
          onOpenChange={setAsk}
          title="Change which events?"
          line="Chapter repeats every Sunday."
          actions={
            <>
              <Button size="small" onClick={() => setAsk(false)}>
                Cancel
              </Button>
              <Button size="small" variant="main" onClick={() => setAsk(false)}>
                Save
              </Button>
            </>
          }
        />
      </Sample>
      <Sample label="confirming something that destroys">
        <Button size="small" onClick={() => setRemove(true)}>
          Delete this message?
        </Button>
        <Dialog
          open={remove}
          onOpenChange={setRemove}
          title="Delete this message?"
          line="It disappears for everyone in # cabinet."
          actions={
            <>
              <Button size="small" onClick={() => setRemove(false)}>
                Cancel
              </Button>
              <Button
                size="small"
                variant="danger"
                onClick={() => {
                  setRemove(false);
                  toast({
                    line: "Deleted",
                    action: { label: "Undo", onAction: noop },
                  });
                }}
              >
                Delete
              </Button>
            </>
          }
        />
      </Sample>
      <Sample label="a title long enough to wrap">
        <Button size="small" onClick={() => setMember(true)}>
          Remove Sam Example?
        </Button>
        <Dialog
          open={member}
          onOpenChange={setMember}
          title="Remove Sam Example from Test Chapter?"
          line="They lose their roles and their place in every channel."
          actions={
            <>
              <Button size="small" onClick={() => setMember(false)}>
                Keep them
              </Button>
              <Button
                size="small"
                variant="danger"
                onClick={() => setMember(false)}
              >
                Remove
              </Button>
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
          trigger={<Button size="small">Every week on Sunday</Button>}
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
      <Sample
        stack
        label="Empty line: one line where the rows would be, with the first action"
      >
        <Group>
          <EmptyLine action={<LinkButton>Give a task</LinkButton>}>
            No tasks yet.
          </EmptyLine>
        </Group>
      </Sample>
      <Sample stack label="Empty line: a search that matched nothing">
        <EmptyLine>Nothing for &quot;banquet&quot;</EmptyLine>
      </Sample>
      <Sample
        stack
        label="Error card: a failure that trying again can fix. The line is the failure's own shared words; the retry dims in place (press it)."
      >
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
      <Sample
        stack
        label="Error card: a refusal. No retry is offered, because it would be refused again."
      >
        <ErrorCard
          title="Recruitment didn't load"
          error={REFUSED}
          onRetry={noop}
        />
      </Sample>
      <Sample stack label="Error card: a screen's better words">
        <ErrorCard
          title="Google Drive stopped syncing"
          body="Northfield's link to Google expired on Tuesday."
        />
      </Sample>
      <Sample stack label="Skeleton: the loaded shape, here a directory's rows">
        <Skeleton label="Loading the directory">
          <Group>
            <SkeletonRow width="medium" />
            <SkeletonRow width="long" />
            <SkeletonRow width="short" />
          </Group>
        </Skeleton>
      </Sample>
      <Sample
        stack
        label="Skeleton: lines of text that are loading, by SkeletonLine"
      >
        <Skeleton
          label="Loading the description"
          className="fr:flex fr:flex-col fr:gap-2.5"
        >
          <SkeletonLine width="full" />
          <SkeletonLine width="long" />
          <SkeletonLine width="short" size="meta" />
        </Skeleton>
      </Sample>
      <Sample stack label="Skeleton: compact rows with a thing's face">
        <Skeleton label="Loading documents">
          <Group>
            <SkeletonRow lead="thing" size="compact" width="long" />
            <SkeletonRow lead="thing" size="compact" width="medium" />
          </Group>
        </Skeleton>
      </Sample>
    </div>
  );
}

function Toasts() {
  return (
    <Samples>
      <Sample label="a line">
        <Button size="small" onClick={() => toast({ line: "Link copied" })}>
          Copy link
        </Button>
      </Sample>
      <Sample label="a line with Undo">
        <Button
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
        >
          Move
        </Button>
      </Sample>
      <Sample label="an error that can be tried again">
        <Button
          size="small"
          onClick={() =>
            errorToast({
              line: "Couldn't forward. You're offline.",
              retry: () => toast({ line: "Forwarded" }),
            })
          }
        >
          Forward
        </Button>
      </Sample>
      <Sample label="an error that can't">
        <Button
          size="small"
          onClick={() =>
            errorToast({
              line: "Couldn't forward. That message was deleted.",
            })
          }
        >
          Forward a deleted message
        </Button>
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
          size="small"
          onClick={() =>
            guard.attempt(() => {
              setMajor("cs");
              toast({
                line: changed ? "Changes discarded" : "Closed, nothing to lose",
              });
            })
          }
        >
          Cancel
        </Button>
        <Button
          size="small"
          variant="main"
          unmet={changed ? null : "Nothing has changed"}
          onClick={() => setMajor("cs")}
        >
          Save
        </Button>
        {guard.dialog}
      </Sample>
      <Sample label="the mark on a form that opened with a kept draft">
        {restored ? (
          <DraftRestored onDiscard={() => setRestored(false)} />
        ) : (
          <LinkButton onClick={() => setRestored(true)}>
            Show the mark again
          </LinkButton>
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
      icon: <Symbol name="calendar" />,
      onSelect: noop,
    },
    { label: "Event types", icon: <Symbol name="edit" />, onSelect: noop },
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
            action={<Button>Edit</Button>}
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
  const [agreed, setAgreed] = useState(false);
  const [reminded, setReminded] = useState(true);
  return (
    <Samples>
      <Sample label="Checkbox, empty: a ring">
        <Checkbox checked={agreed} onCheckedChange={setAgreed}>
          I agree to the Terms of Service and the Privacy Policy
        </Checkbox>
      </Sample>
      <Sample label="Checkbox, ticked: the main button's white, never the chapter's colour">
        <Checkbox checked={reminded} onCheckedChange={setReminded}>
          Remind me the day before
        </Checkbox>
      </Sample>
      <Sample label="Checkbox that can't be changed">
        <Checkbox checked disabled onCheckedChange={noop}>
          Required by your chapter
        </Checkbox>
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
  { name: "Checkbox", body: <Checkboxes /> },
  { name: "Switch", body: <OnOffSwitches /> },
  { name: "Chip", body: <Chips /> },
  { name: "Emoji", body: <Emojis /> },
  { name: "Message card", body: <MessageCards /> },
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
  { name: "Figures and people", body: <FiguresAndPeople /> },
  { name: "Fact row", body: <FactRows /> },
  { name: "Status symbol", body: <StatusSymbols /> },
  { name: "Progress", body: <Progress /> },
  { name: "Face", body: <Faces /> },
  { name: "Empty line, Error card and Skeleton", body: <States /> },
  { name: "Toast", body: <Toasts /> },
  { name: "Unsaved-changes guard", body: <UnsavedGuard /> },
  { name: "Contrast", body: <Contrast /> },
];
