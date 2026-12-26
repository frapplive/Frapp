import { webLook } from "../look/web";
import type { PaperChipLook } from "./paper-chip.look";
import {
  CHECK,
  chipPicks,
  roleDot,
  type PaperChipProps,
} from "./paper-chip.model";

const uiClass = webLook<PaperChipLook>("paper-chip");

/** A pill on a sheet or a ticket. What a press does is the caller's, around it. */
export function PaperChip(props: PaperChipProps) {
  const { size, on, color, fill, dotted } = chipPicks(props);
  return (
    <span className={uiClass("frame", { size, on, picked: fill })}>
      {props.picked ? (
        <svg
          aria-hidden="true"
          viewBox={CHECK.view}
          fill="none"
          className={uiClass("check")}
        >
          <path
            d={CHECK.line}
            strokeWidth={CHECK.width}
            strokeLinecap="round"
            strokeLinejoin="round"
            className={uiClass("tick")}
          />
        </svg>
      ) : null}
      {dotted ? (
        <span
          aria-hidden="true"
          className={uiClass("dot", { color })}
          style={roleDot(props.roleColor)}
        />
      ) : null}
      {props.lead}
      <span className={uiClass("word", { on }, "fr:shrink")}>{props.word}</span>
      {props.end}
    </span>
  );
}
