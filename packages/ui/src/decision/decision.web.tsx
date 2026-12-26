import { Glyph } from "../glyph/glyph.web";
import { wide } from "../look/share";
import { webLook } from "../look/web";
import type { DecisionLook } from "./decision.look";
import { decisionRead, type DecisionProps } from "./decision.model";

const uiClass = webLook<DecisionLook>("decision");
const WORDS_CLASS = "fr:max-w-full fr:break-words";

/** Something a meeting decided. What a press on a part does is the caller's. */
export function Decision(props: DecisionProps<string>) {
  const { title, text, vote, remove, children } = props;
  const { picks, mark } = decisionRead(props);
  const titleClass = uiClass("title", {}, WORDS_CLASS);
  return (
    <div className={uiClass("frame")}>
      <span aria-hidden="true" className={uiClass("disc", picks)}>
        <Glyph {...mark} size="small" />
      </span>
      <div className={uiClass("body", {}, "fr:min-w-0")}>
        {typeof title === "string" ? (
          <p className={titleClass}>{title}</p>
        ) : (
          title(titleClass)
        )}
        {text ? (
          <p
            className={uiClass(
              "text",
              {},
              `${WORDS_CLASS} fr:whitespace-pre-line`,
            )}
          >
            {text}
          </p>
        ) : null}
        {vote ? (
          <div className={uiClass("vote")}>
            {vote.share !== null ? (
              <span aria-hidden="true" className={uiClass("track")}>
                <span
                  className={uiClass("fill", picks)}
                  style={{ width: wide(vote.share) }}
                />
              </span>
            ) : null}
            <p className={uiClass("count")}>{vote.words}</p>
          </div>
        ) : null}
        {children ? <div className={uiClass("set")}>{children}</div> : null}
      </div>
      {remove?.(<Glyph name="cross" tone="page" />)}
    </div>
  );
}
