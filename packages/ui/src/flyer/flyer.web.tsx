import { webLook } from "../look/web";
import type { FlyerLook } from "./flyer.look";
import { HOLES, tabsOf, type FlyerProps } from "./flyer.model";

const uiClass = webLook<FlyerLook>("flyer");

/**
 * Something anyone may take, as a flyer. What a press does is the caller's,
 * whose own press for taking it lies over the tabs.
 */
export function Flyer({ title, line, tab, held, size, lean }: FlyerProps) {
  return (
    <span className={uiClass("frame", { size, lean })}>
      <span className={uiClass("words", { size })}>
        <span className={uiClass("title", { size }, "fr:line-clamp-3")}>
          {title}
        </span>
        {line ? (
          <span className={uiClass("line", {}, "fr:line-clamp-3")}>{line}</span>
        ) : null}
      </span>
      {tab ? (
        <>
          <span aria-hidden="true" className={uiClass("tear")}>
            <svg className={uiClass("cut")}>
              <line
                x2="100%"
                y1="50%"
                y2="50%"
                strokeWidth={2}
                strokeDasharray={HOLES}
                className={uiClass("holes")}
              />
            </svg>
          </span>
          <span
            aria-hidden="true"
            className={uiClass("tabs", {
              size,
              state: held ? "held" : undefined,
            })}
          >
            {Array.from({ length: tabsOf(size) }, (_, at) => (
              <span
                key={at}
                className={uiClass("tab", { at: at ? undefined : "first" })}
              >
                <span className={uiClass("word", { size })}>{tab}</span>
              </span>
            ))}
          </span>
        </>
      ) : null}
    </span>
  );
}
