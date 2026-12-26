import { webLook } from "../look/web";
import type { ClassCardLook } from "./class-card.look";
import { classCardPicks, type ClassCardProps } from "./class-card.model";

const uiClass = webLook<ClassCardLook>("class-card");

/** A class. What a press does is the caller's, around it. */
export function ClassCard(props: ClassCardProps) {
  const { code, name, line } = props;
  const picks = classCardPicks(props);
  return (
    <span className={uiClass("frame")}>
      <span className={uiClass("band", picks)}>
        <span className={uiClass("code")}>{code}</span>
      </span>
      <span className={uiClass("body", picks)}>
        {name ? (
          <span className={uiClass("name", { size: picks.size })}>{name}</span>
        ) : null}
        <span className={uiClass("line", { size: picks.size })}>{line}</span>
      </span>
    </span>
  );
}
