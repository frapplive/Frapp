import { Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { TickBox } from "../box/box.phone";
import { Details } from "../detail/detail.phone";
import { Labels } from "../label/label.phone";
import { phoneLook } from "../look/phone";
import { taskCardLook } from "./task-card.look";
import {
  GLYPHS,
  openedTaskPicks,
  taskCardPicks,
  type OpenedTaskProps,
  type TaskCardProps,
  type TaskStepProps,
} from "./task-card.model";

const ui = phoneLook(taskCardLook);
type At = ReturnType<typeof ui>;
/** How long a name runs before it is cut, and the line under it. */
const LINES = 3;

/** What waits on somebody, as a card. What a press does is the caller's. */
export function TaskCard(props: TaskCardProps) {
  const { box, lead, title, line, details, take, end } = props;
  const picks = taskCardPicks(props);
  const { size, state, corner, button } = picks;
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
        {take ? (
          <View {...ui("take", { button })}>
            <Text {...ui("takeWord")} numberOfLines={1} adjustsFontSizeToFit>
              {take}
            </Text>
          </View>
        ) : null}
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

/** One step of a task. What a press does is the caller's. */
export function TaskStep(props: TaskStepProps<At>) {
  const { step, held, words, over, remove } = props;
  return (
    <View {...ui("step", { step })}>
      <View {...ui("mark", { step, tick: held ? "held" : undefined })}>
        {step === "add" ? (
          <Glyph line={GLYPHS.plus} />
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
      {remove?.(<Glyph line={GLYPHS.cross} />)}
    </View>
  );
}

function Glyph({ line }: { line: string }) {
  return (
    <Svg viewBox={GLYPHS.view} {...ui("glyph")}>
      <Path
        d={line}
        fill="none"
        strokeWidth={GLYPHS.width}
        strokeLinecap="round"
        {...ui("pen")}
      />
    </Svg>
  );
}
