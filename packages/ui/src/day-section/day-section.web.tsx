import type { ReactNode } from "react";
import { webLook } from "../look/web";
import type { DaySectionLook } from "./day-section.look";
import { daySays, type DaySectionProps } from "./day-section.model";

const uiClass = webLook<DaySectionLook>("day-section");

/** A name and what is beside it: a day's date, or how many a section holds. */
export function DayHeading({
  heading,
  after,
  action,
}: {
  heading: string;
  after?: ReactNode;
  /** At the line's end. */
  action?: ReactNode;
}) {
  return (
    <div className={uiClass("heading", {}, "fr:items-baseline")}>
      <h2 className={uiClass("name")}>{heading}</h2>
      {after ? <p className={uiClass("after")}>{after}</p> : null}
      {action ? <div className="fr:ml-auto fr:flex">{action}</div> : null}
    </div>
  );
}

/** One day: its name and date over what is on it. */
export function DaySection({ heading, date, children }: DaySectionProps) {
  return (
    <section
      aria-label={daySays({ heading, date })}
      className={uiClass("section")}
    >
      <DayHeading heading={heading} after={date} />
      {children}
    </section>
  );
}
