import { webLook } from "../look/web";
import type { PointsLook } from "./points.look";
import type { PointProps, PointsProps } from "./points.model";

const uiClass = webLook<PointsLook>("points");

/** What happened, a line each. */
export function Points({ children }: PointsProps) {
  return <ul className={uiClass("frame")}>{children}</ul>;
}

export function Point({ words }: PointProps<string>) {
  const wordsClass = uiClass("words", {}, "fr:max-w-full fr:break-words");
  return (
    <li className={uiClass("point")}>
      <span aria-hidden="true" className={uiClass("mark")}>
        <span className={uiClass("dot")} />
      </span>
      <div className={uiClass("said", {}, "fr:min-w-0")}>
        {typeof words === "string" ? (
          <p className={wordsClass}>{words}</p>
        ) : (
          words(wordsClass)
        )}
      </div>
    </li>
  );
}
