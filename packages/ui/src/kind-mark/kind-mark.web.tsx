import { webLook } from "../look/web";
import type { KindMarkLook } from "./kind-mark.look";
import type { KindMarkProps } from "./kind-mark.model";

const uiClass = webLook<KindMarkLook>("kind-mark");

/** An event type, as the ticket its events are drawn on. */
export function KindTicket({ color }: KindMarkProps) {
  return (
    <span aria-hidden="true" className={uiClass("ticket")}>
      <span className={uiClass("stub", { color })} />
      <span className={uiClass("rest", { color })}>
        <span className={uiClass("line", { of: "name" })} />
        <span className={uiClass("line", { of: "place" })} />
      </span>
    </span>
  );
}

/** A recruitment stage, in the color everyone in it wears. */
export function KindBar({ color }: KindMarkProps) {
  return <span aria-hidden="true" className={uiClass("bar", { color })} />;
}
