import { Glyph } from "../glyph/glyph.web";
import { webLook } from "../look/web";
import { Spinner } from "../spinner/spinner.web";
import type { MadeRowsLook } from "./made-rows.look";
import { madeRowIs, type MadeRowsProps } from "./made-rows.model";

const uiClass = webLook<MadeRowsLook>("made-rows");
const WORDS_CLASS = "fr:wrap-anywhere fr:transition-colors";

/** What a new chapter or council gets, each one ticked when it has it. */
export function MadeRows({
  rows,
  beside = false,
}: MadeRowsProps & {
  /** The words stand beside the house, not under it. */
  beside?: boolean;
}) {
  const at = beside ? "beside" : undefined;
  return (
    <ul
      aria-live="polite"
      className={uiClass("rows", { at }, "fr:m-0 fr:list-none")}
    >
      {rows.map(({ key, words, state, spoken }) => {
        const is = madeRowIs(state);
        return (
          <li key={key} className={uiClass("row")}>
            {is ? (
              <span aria-hidden="true" className={uiClass("mark", { is })}>
                {is === "done" ? (
                  <Glyph name="check" tone="ink" size="small" />
                ) : null}
              </span>
            ) : (
              <Spinner />
            )}
            <span className="fr:sr-only">{spoken}</span>
            <span
              aria-hidden="true"
              className={uiClass("words", { is }, WORDS_CLASS)}
            >
              {words}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
