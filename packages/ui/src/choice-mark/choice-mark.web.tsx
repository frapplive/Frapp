import { Glyph } from "../glyph/glyph.web";
import { webLook } from "../look/web";
import type { ChoiceMarkLook } from "./choice-mark.look";
import { choiceMarkPicks, type ChoiceMarkProps } from "./choice-mark.model";

const uiClass = webLook<ChoiceMarkLook>("choice-mark");

/** The mark before a choice. The row it is in takes the press, and says it. */
export function ChoiceMark(props: ChoiceMarkProps) {
  return (
    <span
      aria-hidden="true"
      className={uiClass(
        "frame",
        choiceMarkPicks(props),
        "fr:transition-colors",
      )}
    >
      {props.checked ? <Glyph name="check" tone="ink" size="small" /> : null}
    </span>
  );
}
