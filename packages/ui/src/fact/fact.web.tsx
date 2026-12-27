import { webLook } from "../look/web";
import type { FactLook } from "./fact.look";
import { splitAtSign, type FactProps } from "./fact.model";

const uiClass = webLook<FactLook>("fact");

/** One fact about a person. What a press does is the caller's. */
export function Fact({
  label,
  value = "",
  is = "known",
  place = "box",
  mark,
  end,
  control,
  around = (drawn) => drawn,
}: FactProps) {
  const split = splitAtSign(value);
  return (
    <span className={uiClass("frame", { place })}>
      <span className={uiClass("label", {}, "fr:break-words")}>{label}</span>
      <span className={uiClass("beside")}>
        {control ??
          around(
            <span
              className={uiClass(
                "value",
                { value: is },
                "fr:shrink fr:break-words fr:tabular-nums fr:decoration-line-strong fr:underline-offset-4 fr:hover:decoration-text",
              )}
            >
              {split ? (
                <>
                  {split[0]}
                  <wbr />
                  {split[1]}
                </>
              ) : (
                value
              )}
            </span>,
          )}
        {mark}
      </span>
      {end}
    </span>
  );
}
