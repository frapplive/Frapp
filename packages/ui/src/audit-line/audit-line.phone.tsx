import { Text } from "react-native";
import { emojiText } from "../emoji/emoji.phone";
import { phoneLook } from "../look/phone";
import { auditLineLook } from "./audit-line.look";
import type { AuditLineProps } from "./audit-line.model";

const ui = phoneLook(auditLineLook);

/** One quiet line for a change to the chapter, in its log. */
export function AuditLine({ says, detail, asides }: AuditLineProps) {
  return (
    <Text {...ui("line")}>
      {emojiText(says, "meta")}
      {detail ? `: ${detail}` : null}
      {asides.map((aside) => (
        <Text key={aside} {...ui("aside")}>{`  ${aside}`}</Text>
      ))}
    </Text>
  );
}
