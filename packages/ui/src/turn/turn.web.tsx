import type { ReactNode, Ref } from "react";
import { webLook } from "../look/web";
import type { TurnLook } from "./turn.look";
import type { QuestionProps, ReadStepProps, SourceProps } from "./turn.model";

const uiClass = webLook<TurnLook>("turn");

/** What was asked. `at` finds its words, to tell whether folding hides any. */
export function Question({
  children,
  folded,
  more,
  at,
}: QuestionProps & { at?: Ref<HTMLHeadingElement> }) {
  return (
    <div className={uiClass("asked")}>
      <div className={uiClass("bubble")}>
        <h3
          ref={at}
          className={uiClass(
            "question",
            {},
            // As many as the phone's `FOLDED_LINES`.
            `fr:break-words fr:whitespace-pre-wrap ${folded ? "fr:line-clamp-6" : ""}`,
          )}
        >
          {children}
        </h3>
      </div>
      {more}
    </div>
  );
}

/** One kind of thing Frapp read. */
export function ReadStep({ icon, words, failed, last }: ReadStepProps) {
  return (
    <span className={uiClass("step", { step: last ? "last" : undefined })}>
      <span className={uiClass("rail")}>
        {icon}
        {last ? null : <span className={uiClass("line")} />}
      </span>
      <span
        className={uiClass("stepWords", {
          read: failed ? "failed" : undefined,
        })}
      >
        {words}
      </span>
    </span>
  );
}

/** One place an answer came from. What a press does is the caller's. */
export function Source({ icon, name, kind, day }: SourceProps) {
  return (
    <span className={uiClass("source")}>
      {icon}
      <span className={uiClass("sourceWords")}>
        <span
          className={uiClass(
            "sourceName",
            {},
            "fr:line-clamp-2 fr:break-words",
          )}
        >
          {name}
        </span>
        {kind ? (
          <span className={uiClass("sourceKind", {}, "fr:truncate")}>
            {kind}
          </span>
        ) : null}
      </span>
      {day ? <span className={uiClass("sourceDay")}>{day}</span> : null}
    </span>
  );
}

/** Frapp's gold round what it offers to make, until someone says yes. */
export function Offer({ children }: { children: ReactNode }) {
  return <div className={uiClass("offer")}>{children}</div>;
}

/** That it was made, under it. */
export function Done({
  icon,
  children,
}: {
  icon: ReactNode;
  children: string;
}) {
  return (
    <p role="status" className={uiClass("done", {}, "fr:m-0")}>
      {icon}
      <span className={uiClass("doneWords")}>{children}</span>
    </p>
  );
}
