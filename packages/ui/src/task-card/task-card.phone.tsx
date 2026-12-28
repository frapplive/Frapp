import type { PaperBox } from "@repo/hooks/paper-box";
import { paper } from "@repo/theme/paper";
import { size as sizes, space } from "@repo/theme/phone";
import { moreLabel } from "@repo/validation";
import { type ReactNode, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import { BoxPress, TickBox } from "../box/box.phone";
import { CardPress } from "../card-press/card-press.phone";
import { Details } from "../detail/detail.phone";
import { emojiText } from "../emoji/emoji.phone";
import { Glyph } from "../glyph/glyph.phone";
import { Labels } from "../label/label.phone";
import { phoneLook } from "../look/phone";
import { type MenuEntry, MoreMenu, useThingMenu } from "../menu/menu.phone";
import { Symbol, type SymbolName } from "../symbol/symbol.phone";
import { type CardTake, Take, TakePress } from "../take/take.phone";
import { taskCardLook } from "./task-card.look";
import {
  openedTaskPicks,
  taskCardPicks,
  type OpenedTaskProps,
  type TaskCardProps,
  type TaskStepProps,
  type WrittenTaskProps,
} from "./task-card.model";

const ui = phoneLook(taskCardLook);
type At = ReturnType<typeof ui>;
/** How long a name runs before it is cut, and the line under it. */
const LINES = 3;

/** What waits on somebody, as a card. What a press does is the caller's. */
export function TaskCard(props: TaskCardProps) {
  const { box, lead, title, line, details, take, end } = props;
  const picks = taskCardPicks(props);
  const { size, state, corner } = picks;
  return (
    <View {...ui("frame", { size })}>
      <View {...ui("stub", { size })}>
        {box ? <TickBox state={box} size={size} /> : lead}
      </View>
      <View {...ui("body", { size, corner })}>
        <View {...ui("words")}>
          <Text {...ui("title", { size, state })} numberOfLines={LINES}>
            {title}
          </Text>
          {line ? (
            <Text
              {...ui("line", { size, line: picks.line })}
              numberOfLines={LINES}
            >
              {line}
            </Text>
          ) : null}
          {details?.length ? <Details details={details} /> : null}
        </View>
        {end ? <View {...ui("end")}>{end}</View> : null}
        {take ? <Take word={take} held={props.held} /> : null}
      </View>
    </View>
  );
}

/** A task, opened. What a press on a part does is the caller's. */
export function OpenedTask(props: OpenedTaskProps<At>) {
  const { box, lead, over, name, due, by, menu, about, labels, asked } = props;
  const { line, corner, field } = openedTaskPicks(props);
  return (
    <View {...ui("sheet")}>
      <View {...ui("side")}>{box ? <TickBox state={box} /> : lead}</View>
      <View {...ui("main")}>
        <View {...ui("head", { corner })}>
          <View {...ui("nameBox", { field })}>
            {typeof name === "string" ? (
              <Text {...ui("name")} accessibilityRole="header">
                {name}
              </Text>
            ) : (
              name(ui("name"))
            )}
          </View>
          {due ? <Text {...ui("due", { line })}>{due}</Text> : null}
          {by ? <Text {...ui("by")}>{by}</Text> : null}
        </View>
        {typeof about === "string" ? (
          <Text {...ui("about")}>{about}</Text>
        ) : (
          about?.(ui("about"))
        )}
        {labels && labels.length > 0 ? (
          <Labels labels={labels} on="card" />
        ) : null}
        {asked?.map(({ text, bad }) => (
          <Text key={text} {...ui("asked", { line: bad ? "late" : undefined })}>
            {text}
          </Text>
        ))}
        {props.children ? <View {...ui("steps")}>{props.children}</View> : null}
      </View>
      {over}
      {menu ? <View {...ui("menu")}>{menu}</View> : null}
    </View>
  );
}

/** A task still to be made, being written where it stands. */
export function WrittenTask(props: WrittenTaskProps<At>) {
  const { lead, title, line, menu, children } = props;
  return (
    <View {...ui("frame")}>
      <View {...ui("stub")}>{lead}</View>
      <View {...ui("written")}>
        <View {...ui("room")}>
          {typeof title === "string" ? (
            <Text {...ui("title")}>{title}</Text>
          ) : (
            title(ui("title"))
          )}
          {line ? <Text {...ui("line")}>{line}</Text> : null}
        </View>
        {children ? <View {...ui("pills")}>{children}</View> : null}
      </View>
      {menu ? <View {...ui("writtenMenu")}>{menu}</View> : null}
    </View>
  );
}

/** One step of a task. What a press does is the caller's. */
export function TaskStep(props: TaskStepProps<At>) {
  const { step, held, words, over, remove } = props;
  return (
    <View {...ui("step", { step })}>
      <View {...ui("mark", { step, tick: held ? "held" : undefined })}>
        {step === "add" ? (
          <Glyph name="plus" tone="card" />
        ) : step === "bullet" ? (
          <View {...ui("bullet")} />
        ) : (
          <TickBox state={step} size="small" on="dark" />
        )}
      </View>
      <View {...ui("stepBox")}>
        {typeof words === "string" ? (
          // The press over a step says its words.
          <Text {...ui("stepWords", { step })} aria-hidden={!!over}>
            {words}
          </Text>
        ) : (
          words(ui("stepWords", { step }))
        )}
      </View>
      {over}
      {remove?.(<Glyph name="cross" tone="card" />)}
    </View>
  );
}

/** A row of a card's menu, told the card: what it opens is beside it. */
type ToldCard<Row> = Row extends MenuEntry
  ? Omit<Row, "onSelect"> & { onSelect: (card: View | null) => void }
  : never;
export type CardAction = ToldCard<Exclude<MenuEntry, "separator">>;

/**
 * What waits on somebody, under a finger: a press
 * opens it and a hold is its menu. Its box and its gold button are presses of
 * their own beside the card's and not inside it, so a screen reader finds
 * each.
 */
export function PressedTask({
  track,
  title,
  line,
  label = [title, line].filter(Boolean).join(", "),
  late,
  box,
  symbol,
  lead = symbol ? (
    <Symbol name={symbol} size="large" tint={paper.ink} />
  ) : undefined,
  take,
  end,
  menu,
  more = false,
  current = false,
  onPressIn,
  onHold,
  onOpen,
}: {
  track: string;
  title: string;
  line?: string;
  /** All it says, in one line. */
  label?: string;
  late?: boolean;
  /** Its box, with the press that ticks it, or only drawn. */
  box?: PaperBox | "open" | "done" | "free" | null;
  /** What it is, or whose (`lead`), where there is no box. */
  symbol?: SymbolName;
  lead?: ReactNode;
  take?: CardTake | null;
  end?: ReactNode;
  menu?: readonly (CardAction | "separator")[];
  /** Its menu has a ⋯ on it too. */
  more?: boolean;
  /** The one a link named: a ring round it. */
  current?: boolean;
  onPressIn?: () => void;
  /** A hold, for a card with no menu of its own: a message's. */
  onHold?: () => void;
  onOpen?: () => void;
}) {
  const node = useRef<View>(null);
  const entries = menu?.map((action) =>
    action === "separator"
      ? action
      : { ...action, onSelect: () => action.onSelect(node.current) },
  );
  const thing = useThingMenu(entries, { label: title, box: node });
  // Over all of it, its box and its button among it: a hold is never a press.
  const hold = thing.onLongPress ?? onHold;
  const press = box && typeof box !== "string" ? box : null;
  return (
    <View ref={node} collapsable={false}>
      <CardPress
        track={track}
        label={label}
        ring={current ? "current" : undefined}
        held={thing.isOpen}
        // With nothing to open and no menu it is only read.
        accessibilityRole={onOpen || menu ? "button" : undefined}
        accessibilityState={{
          disabled: onOpen ? undefined : true,
          selected: current || undefined,
        }}
        {...thing.actions}
        onPress={onOpen}
        onPressIn={onPressIn}
        onLongPress={hold}
      >
        <TaskCard
          title={emojiText(title, "title")}
          line={line}
          late={late}
          box={typeof box === "string" ? box : press && boxState(press)}
          lead={lead}
          take={take?.word}
          held={take ? take.unmet !== null || take.pending : undefined}
          end={end}
          corner={more ? "menu" : undefined}
        />
      </CardPress>
      {press ? <BoxPress box={press} onHold={hold} /> : null}
      {take ? <TakePress take={take} onHold={hold} /> : null}
      {more && entries ? (
        <View style={styles.more} pointerEvents="box-none">
          <MoreMenu
            track={`${track}: more`}
            label={moreLabel(title)}
            entries={entries}
          />
        </View>
      ) : null}
      {thing.node}
    </View>
  );
}

/** Cards, one under another. */
export function TaskStack({ children }: { children: ReactNode }) {
  return <View style={styles.stack}>{children}</View>;
}

const boxState = ({ done }: PaperBox) => (done ? "done" : "open");

const styles = StyleSheet.create({
  more: {
    position: "absolute",
    top: 0,
    right: space[0.5],
    bottom: 0,
    justifyContent: "center",
  },
  stack: { gap: space[2.5], paddingHorizontal: sizes.screenInset },
});
