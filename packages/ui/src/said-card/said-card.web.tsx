import { webLook } from "../look/web";
import type { SaidCardLook } from "./said-card.look";
import { saidCardDrawn, type SaidCardProps } from "./said-card.model";

const uiClass = webLook<SaidCardLook>("said-card");

/** What someone said about something, in their own words. */
export function SaidCard(props: SaidCardProps) {
  const { title, holds, children } = props;
  const { quote, lines } = saidCardDrawn(props);
  return (
    <section aria-label={title} className={uiClass("frame", { holds })}>
      <p className={uiClass("title")}>{title}</p>
      {quote ? <p className={uiClass("quote")}>{quote}</p> : null}
      {lines.map((line, at) => (
        <p key={at} className={uiClass("line")}>
          {line}
        </p>
      ))}
      {children}
    </section>
  );
}
