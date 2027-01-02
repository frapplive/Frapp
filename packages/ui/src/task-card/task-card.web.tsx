"use client";

import type { PaperBox } from "@repo/hooks/paper-box";
import { moreLabel } from "@repo/validation";
import { Children, type ReactNode } from "react";
import { BoxPress, TickBox } from "../box/box.web";
import { CardPress, CardRead } from "../card-press/card-press.web";
import { Details } from "../detail/detail.web";
import { EmojiText } from "../emoji/emoji.web";
import { Glyph } from "../glyph/glyph.web";
import { Labels } from "../label/label.web";
import { webLook } from "../look/web";
import { ContextMenu, type MenuEntries, MoreMenu } from "../menu/menu.web";
import type { OpensAt } from "../page-move/page-move.web";
import { Symbol, type SymbolName } from "../symbol/symbol.web";
import { type CardTake, Take, TakePress } from "../take/take.web";
import type { TaskCardLook } from "./task-card.look";
import {
  openedTaskPicks,
  taskCardPicks,
  type OpenedTaskProps,
  type TaskCardProps,
  type TaskStepProps,
  type WrittenTaskProps,
} from "./task-card.model";

const uiClass = webLook<TaskCardLook>("task-card");
const WORDS_CLASS = "fr:max-w-full fr:break-words";
const CLAMP_CLASS = "fr:line-clamp-4 fr:break-words";
const TITLE_CLASS = "fr:line-clamp-3 fr:text-balance fr:break-words";

/** What waits on somebody, as a card. What a press does is the caller's. */
export function TaskCard(props: TaskCardProps) {
  const { box, lead, title, line, details, take, end } = props;
  const picks = taskCardPicks(props);
  const { size, state, corner } = picks;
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
        {take ? <Take word={take} held={props.held} /> : null}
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

/** A task still to be made, being written where it stands. */
export function WrittenTask(props: WrittenTaskProps<string>) {
  const { lead, title, line, menu, children } = props;
  const titleClass = uiClass("title", {}, WORDS_CLASS);
  return (
    <div className={uiClass("frame")}>
      <div className={uiClass("stub")}>{lead}</div>
      <div className={uiClass("written", {}, "fr:min-w-0")}>
        <div className={uiClass("room")}>
          {typeof title === "string" ? (
            <p className={titleClass}>{title}</p>
          ) : (
            title(titleClass)
          )}
          {line ? (
            <p className={uiClass("line", {}, WORDS_CLASS)}>{line}</p>
          ) : null}
        </div>
        {children ? <div className={uiClass("pills")}>{children}</div> : null}
      </div>
      {menu ? <div className={uiClass("writtenMenu")}>{menu}</div> : null}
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
          <Glyph name="plus" tone="card" />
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
      {remove?.(<Glyph name="cross" tone="card" />)}
    </div>
  );
}

/**
 * What waits on somebody, under the pointer: it goes to `href`, or a press is
 * `onOpen`'s, or with neither and no menu it is only read, and a right click
 * is its menu. Its box and its gold button are presses of their own beside the
 * card's and not inside it, so a keyboard finds each.
 */
export function PressedTask({
  track,
  title,
  line,
  label = [title, line].filter(Boolean).join(", "),
  late,
  box,
  icon,
  small = false,
  lead = icon ? (
    <Symbol name={icon} size={small ? "small" : "regular"} />
  ) : undefined,
  take,
  end,
  menu,
  menuLabel = moreLabel(title),
  more = false,
  current = false,
  href,
  at,
  warm,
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
  icon?: SymbolName;
  lead?: ReactNode;
  take?: CardTake | null;
  end?: ReactNode;
  /** Its right click. */
  menu?: MenuEntries;
  menuLabel?: string;
  /** Its menu has a ⋯ on it too. */
  more?: boolean;
  /** What it goes to is open beside it, or it is the one a link named; `"page"` where that is the page itself. */
  current?: boolean | "page";
  /** One in the sidebar. */
  small?: boolean;
  href?: string;
  /** Where `href` opens, when the press says. */
  at?: OpensAt;
  /** `warmsAddress` of where `onOpen` goes. */
  warm?: { "data-warm": string };
  onOpen?: () => void;
}) {
  const press = box && typeof box !== "string" ? box : null;
  const worn = {
    label,
    corners: small ? "control" : undefined,
    ring: current ? "current" : undefined,
  } as const;
  const page = current === "page" ? "page" : undefined;
  const drawn = (
    <TaskCard
      title={<EmojiText text={title} />}
      line={line}
      late={late}
      box={press ? (press.done ? "done" : "open") : (box as "open" | null)}
      lead={lead}
      take={take?.word}
      held={take ? take.unmet !== null || take.pending : undefined}
      end={end}
      corner={more ? "menu" : undefined}
      small={small}
    />
  );
  const card = (
    <div className="fr:relative fr:min-w-0">
      {href ? (
        <CardPress
          {...worn}
          track={track}
          href={href}
          at={at}
          aria-current={page}
        >
          {drawn}
        </CardPress>
      ) : onOpen || menu ? (
        <CardPress
          {...worn}
          track={track}
          // Its menu's, where it opens nothing: a keyboard finds it here.
          aria-disabled={onOpen ? undefined : true}
          aria-current={page}
          {...warm}
          onClick={onOpen}
        >
          {drawn}
        </CardPress>
      ) : (
        // Nothing to open and no menu, so nothing to press.
        <CardRead {...worn}>{drawn}</CardRead>
      )}
      {press ? <BoxPress box={press} over={small ? "small" : "side"} /> : null}
      {take ? <TakePress take={take} /> : null}
      {more && menu ? (
        <span className="fr:absolute fr:inset-y-0 fr:right-2 fr:flex fr:items-center">
          <MoreMenu size="small" label={menuLabel} entries={menu} />
        </span>
      ) : null}
    </div>
  );
  if (!menu || (typeof menu !== "function" && menu.length === 0)) return card;
  return (
    <ContextMenu entries={menu} label={menuLabel}>
      {card}
    </ContextMenu>
  );
}

/** Cards, one under another. */
export function TaskStack({ children }: { children: ReactNode }) {
  return (
    <div role="list" className="fr:flex fr:flex-col fr:gap-2.5">
      {Children.map(children, (child) =>
        child ? (
          <div role="listitem" className="fr:min-w-0">
            {child}
          </div>
        ) : null,
      )}
    </div>
  );
}
