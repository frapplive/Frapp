import { webLook } from "../look/web";
import type { LabelLook } from "./label.look";
import { labelPicks, type LabelProps, type LabelWord } from "./label.model";

const uiClass = webLook<LabelLook>("label");

/** A word printed small on paper. */
export function Label(props: LabelProps) {
  const picks = labelPicks(props);
  return (
    <span className={uiClass("frame", picks)}>
      <span className={uiClass("word", picks)}>{props.word}</span>
    </span>
  );
}

/** What something is, in a word each, on a sheet. */
export function Labels({ labels }: { labels: readonly LabelWord[] }) {
  return (
    <span className={uiClass("row")}>
      {labels.map((label) => (
        <Label key={label.word} {...label} />
      ))}
    </span>
  );
}
