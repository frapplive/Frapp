import { EmojiText } from "../emoji/emoji.web";
import { webLook } from "../look/web";
import type { AuditLineLook } from "./audit-line.look";
import type { AuditLineProps } from "./audit-line.model";

const uiClass = webLook<AuditLineLook>("audit-line");

/** One quiet line for a change to the chapter, in its log. */
export function AuditLine({ says, detail, asides }: AuditLineProps) {
  return (
    <p className={uiClass("line")}>
      <EmojiText text={says} />
      {detail ? `: ${detail}` : null}
      {asides.map((aside) => (
        <span key={aside} className={uiClass("aside", {}, "fr:ml-2")}>
          {aside}
        </span>
      ))}
    </p>
  );
}
