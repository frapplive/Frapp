import { webLook } from "../look/web";
import type { ChannelFactLook } from "./channel-fact.look";
import type { ChannelFactProps } from "./channel-fact.model";

const uiClass = webLook<ChannelFactLook>("channel-fact");
const ROW_CLASS = "fr:border-t fr:border-line fr:first:border-t-0";

/** One row of a list of facts (`<dl>`), ruled from the one over it. */
export function ChannelFact({
  label,
  value,
  answer,
  children,
}: ChannelFactProps) {
  return (
    <div className={uiClass("row", { answer }, ROW_CLASS)}>
      <dt className={uiClass("label", { answer })}>{label}</dt>
      <dd className={uiClass("value", {}, "fr:break-words")}>
        {value ?? children}
      </dd>
    </div>
  );
}
