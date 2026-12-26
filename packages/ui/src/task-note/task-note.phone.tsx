import { Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { TickBox } from "../box/box.phone";
import { Labels } from "../label/label.phone";
import { phoneLook } from "../look/phone";
import { taskNoteLook } from "./task-note.look";
import {
  GLYPHS,
  taskNotePicks,
  type NoteStepProps,
  type TaskNoteProps,
} from "./task-note.model";

const ui = phoneLook(taskNoteLook);
type At = ReturnType<typeof ui>;

/** A task's note, opened. What a press on a part does is the caller's. */
export function TaskNote(props: TaskNoteProps<At>) {
  const { box, over, name, due, by, menu, about, labels, lines, children } =
    props;
  const { paper, due: dueInk, corner, field } = taskNotePicks(props);
  return (
    <View {...ui("frame", { paper })}>
      <View {...ui("head")}>
        {box ? <TickBox state={box} /> : null}
        <View {...ui("words", { corner })}>
          <View {...ui("nameBox", { field })}>
            {typeof name === "string" ? (
              <Text {...ui("name")} accessibilityRole="header">
                {name}
              </Text>
            ) : (
              name(ui("name"))
            )}
          </View>
          {due ? <Text {...ui("due", { line: dueInk })}>{due}</Text> : null}
          {by ? <Text {...ui("by")}>{by}</Text> : null}
        </View>
      </View>
      {typeof about === "string" ? (
        <Text {...ui("about")}>{about}</Text>
      ) : (
        about?.(ui("about"))
      )}
      {labels && labels.length > 0 ? <Labels labels={labels} /> : null}
      {lines?.map(({ text, bad }) => (
        <Text key={text} {...ui("line", { line: bad ? "bad" : undefined })}>
          {text}
        </Text>
      ))}
      {children ? <View {...ui("steps")}>{children}</View> : null}
      {over}
      {menu ? <View {...ui("menu")}>{menu}</View> : null}
    </View>
  );
}

/** One step of a note. What a press does is the caller's. */
export function NoteStep(props: NoteStepProps<At>) {
  const { step, held, words, over, remove } = props;
  return (
    <View {...ui("step", { step })}>
      <View {...ui("lead", { step, tick: held ? "held" : undefined })}>
        {step === "add" ? (
          <Glyph line={GLYPHS.plus} />
        ) : step === "bullet" ? (
          <View {...ui("bullet")} />
        ) : (
          <TickBox state={step} size="small" />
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
