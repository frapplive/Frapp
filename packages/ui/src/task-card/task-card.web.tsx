import type { ReactNode } from "react";
import { TickBox } from "../box/box.web";
import { Details } from "../detail/detail.web";
import { Labels } from "../label/label.web";
import { webLook } from "../look/web";
import type { TaskCardLook } from "./task-card.look";
import {
  GLYPHS,
  openedTaskPicks,
  taskCardPicks,
  type OpenedTaskProps,
  type TaskCardProps,
  type TaskStepProps,
} from "./task-card.model";

const uiClass = webLook<TaskCardLook>("task-card");
const WORDS_CLASS = "fr:max-w-full fr:break-words";
const CLAMP_CLASS = "fr:line-clamp-3";
const TITLE_CLASS = "fr:line-clamp-3 fr:text-balance";

/** What waits on somebody, as a card. What a press does is the caller's. */
export function TaskCard(props: TaskCardProps) {
  const { box, lead, title, line, details, take, end } = props;
  const picks = taskCardPicks(props);
  const { size, state, corner, button } = picks;
  return (
    <span className={uiClass("frame", { size })}>
      <span className={uiClass("stub", { size })}>
        {box ? <TickBox state={box} size={size} /> : lead}
      </span>
      <span className={uiClass("body", { size, corner })}>
        <span className={uiClass("words")}>
          <span className={uiClass("title", { size, state }, TITLE_CLASS)}>
            {title}
          </span>
          {line ? (
            <span
              className={uiClass(
                "line",
                { size, line: picks.line },
                CLAMP_CLASS,
              )}
            >
              {line}
            </span>
          ) : null}
          {details?.length ? <Details details={details} /> : null}
        </span>
        {end ? <span className={uiClass("end")}>{end}</span> : null}
        {take ? (
          <span aria-hidden="true" className={uiClass("take", { button })}>
            <span className={uiClass("takeWord")}>{take}</span>
          </span>
        ) : null}
      </span>
    </span>
  );
}

/** A task, opened. What a press on a part does is the caller's. */
export function OpenedTask(props: OpenedTaskProps<string>) {
  const { box, lead, over, name, due, by, menu, about, labels, asked } = props;
  const { line, corner, field } = openedTaskPicks(props);
  const nameClass = uiClass("name", {}, WORDS_CLASS);
  const aboutClass = uiClass(
    "about",
    {},
    `${WORDS_CLASS} fr:whitespace-pre-wrap`,
  );
  return (
    <div className={uiClass("sheet")}>
      <div className={uiClass("side")}>
        {box ? <TickBox state={box} /> : lead}
      </div>
      <div className={uiClass("main")}>
        <div className={uiClass("head", { corner })}>
          <div className={uiClass("nameBox", { field })}>
            {typeof name === "string" ? (
              <p className={nameClass}>{name}</p>
            ) : (
              name(nameClass)
            )}
          </div>
          {due ? <p className={uiClass("due", { line })}>{due}</p> : null}
          {by ? <p className={uiClass("by")}>{by}</p> : null}
        </div>
        {typeof about === "string" ? (
          <p className={aboutClass}>{about}</p>
        ) : (
          about?.(aboutClass)
        )}
        {labels && labels.length > 0 ? (
          <Labels labels={labels} on="card" />
        ) : null}
        {asked?.map(({ text, bad }) => (
          <p
            key={text}
            className={uiClass("asked", { line: bad ? "late" : undefined })}
          >
            {text}
          </p>
        ))}
        {props.children ? (
          <div className={uiClass("steps")}>{props.children}</div>
        ) : null}
      </div>
      {over}
      {menu ? <div className={uiClass("menu")}>{menu}</div> : null}
    </div>
  );
}

/** One step of a task. What a press does is the caller's. */
export function TaskStep(props: TaskStepProps<string>) {
  const { step, held, words, over, remove } = props;
  const stepClass = uiClass("stepWords", { step }, WORDS_CLASS);
  return (
    <div className={uiClass("step", { step })}>
      <span
        className={uiClass("mark", { step, tick: held ? "held" : undefined })}
      >
        {step === "add" ? (
          <Glyph line={GLYPHS.plus} />
        ) : step === "bullet" ? (
          <span className={uiClass("bullet")} />
        ) : (
          <TickBox state={step} size="small" on="dark" />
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
