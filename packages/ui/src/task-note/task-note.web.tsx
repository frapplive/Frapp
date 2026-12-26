import type { ReactNode } from "react";
import { TickBox } from "../box/box.web";
import { Labels } from "../label/label.web";
import { webLook } from "../look/web";
import type { TaskNoteLook } from "./task-note.look";
import {
  GLYPHS,
  taskNotePicks,
  type NoteStepProps,
  type TaskNoteProps,
} from "./task-note.model";

const uiClass = webLook<TaskNoteLook>("task-note");
const WORDS_CLASS = "fr:max-w-full fr:break-words";

/** A task's note, opened. What a press on a part does is the caller's. */
export function TaskNote(props: TaskNoteProps<string>) {
  const { box, over, name, due, by, menu, about, labels, lines, children } =
    props;
  const { paper, due: dueInk, corner, field } = taskNotePicks(props);
  const nameClass = uiClass("name", {}, WORDS_CLASS);
  const aboutClass = uiClass(
    "about",
    {},
    `${WORDS_CLASS} fr:whitespace-pre-wrap`,
  );
  return (
    <div className={uiClass("frame", { paper })}>
      <div className={uiClass("head")}>
        {box ? <TickBox state={box} /> : null}
        <div className={uiClass("words", { corner })}>
          <div className={uiClass("nameBox", { field })}>
            {typeof name === "string" ? (
              <p className={nameClass}>{name}</p>
            ) : (
              name(nameClass)
            )}
          </div>
          {due ? (
            <p className={uiClass("due", { line: dueInk })}>{due}</p>
          ) : null}
          {by ? <p className={uiClass("by")}>{by}</p> : null}
        </div>
      </div>
      {typeof about === "string" ? (
        <p className={aboutClass}>{about}</p>
      ) : (
        about?.(aboutClass)
      )}
      {labels && labels.length > 0 ? <Labels labels={labels} /> : null}
      {lines?.map(({ text, bad }) => (
        <p
          key={text}
          className={uiClass("line", { line: bad ? "bad" : undefined })}
        >
          {text}
        </p>
      ))}
      {children ? <div className={uiClass("steps")}>{children}</div> : null}
      {over}
      {menu ? <div className={uiClass("menu")}>{menu}</div> : null}
    </div>
  );
}

/** One step of a note. What a press does is the caller's. */
export function NoteStep(props: NoteStepProps<string>) {
  const { step, held, words, over, remove } = props;
  const stepClass = uiClass("stepWords", { step }, WORDS_CLASS);
  return (
    <div className={uiClass("step", { step })}>
      <span
        className={uiClass("lead", { step, tick: held ? "held" : undefined })}
      >
        {step === "add" ? (
          <Glyph line={GLYPHS.plus} />
        ) : step === "bullet" ? (
          <span className={uiClass("bullet")} />
        ) : (
          <TickBox state={step} size="small" />
        )}
      </span>
      <div className={uiClass("stepBox")}>
        {typeof words === "string" ? (
          // The press over a step says its words.
          <p className={stepClass} aria-hidden={over ? true : undefined}>
            {words}
          </p>
        ) : (
          words(stepClass)
        )}
      </div>
      {over}
      {remove?.(<Glyph line={GLYPHS.cross} />)}
    </div>
  );
}

function Glyph({ line }: { line: string }): ReactNode {
  return (
    <svg
      aria-hidden="true"
      viewBox={GLYPHS.view}
      fill="none"
      className={uiClass("glyph")}
    >
      <path
        d={line}
        strokeWidth={GLYPHS.width}
        strokeLinecap="round"
        className={uiClass("pen")}
      />
    </svg>
  );
}
