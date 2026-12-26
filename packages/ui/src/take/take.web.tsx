import { webLook } from "../look/web";
import type { TakeLook } from "./take.look";
import { takePicks, type TakeProps } from "./take.model";

const uiClass = webLook<TakeLook>("take");

/** A card's button. The press that lies over it is the caller's, and says it. */
export function Take(props: TakeProps) {
  const { tone, button } = takePicks(props);
  return (
    <span aria-hidden="true" className={uiClass("frame", { tone, button })}>
      <span className={uiClass("word", { tone })}>{props.word}</span>
    </span>
  );
}
