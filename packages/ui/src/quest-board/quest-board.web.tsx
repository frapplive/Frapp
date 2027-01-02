import { webLook } from "../look/web";
import type { QuestBoardLook } from "./quest-board.look";
import {
  questDigits,
  questTilt,
  type QuestBoardProps,
  type QuestNoticeProps,
} from "./quest-board.model";

const uiClass = webLook<QuestBoardLook>("quest-board");
const WORDS_CLASS = "fr:max-w-full fr:break-words";

/** The wooden board the notices hang on. */
export function QuestBoard({ title, children }: QuestBoardProps) {
  return (
    <section aria-label={title} className={uiClass("board")}>
      <h2 className={uiClass("sign")}>{title}</h2>
      <ul className={uiClass("notices")}>{children}</ul>
    </section>
  );
}

/** One bounty, pinned to the board. */
export function QuestNotice({
  wanted,
  title,
  facts,
  points,
  state,
  place,
  spoken,
  children,
}: QuestNoticeProps) {
  return (
    <li className={uiClass("notice")}>
      <span className={uiClass("paper", { tilt: questTilt(place) })}>
        <span aria-hidden="true" className={uiClass("nail")} />
        <span role="group" aria-label={spoken} className={uiClass("says")}>
          <span aria-hidden="true" className={uiClass("wanted")}>
            {wanted}
          </span>
          <span
            aria-hidden="true"
            className={uiClass("title", {}, WORDS_CLASS)}
          >
            {title}
          </span>
          {facts ? (
            <span
              aria-hidden="true"
              className={uiClass("facts", {}, WORDS_CLASS)}
            >
              {facts}
            </span>
          ) : null}
          <span aria-hidden="true" className={uiClass("seal")}>
            <span
              className={uiClass(
                "points",
                { digits: questDigits(points) },
                "fr:tabular-nums",
              )}
            >
              {points}
            </span>
          </span>
          {state ? (
            <span aria-hidden="true" className={uiClass("state")}>
              {state}
            </span>
          ) : null}
        </span>
      </span>
      {children ? <span className={uiClass("actions")}>{children}</span> : null}
    </li>
  );
}
