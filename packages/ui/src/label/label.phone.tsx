import { Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { labelLook } from "./label.look";
import { labelPicks, type LabelProps, type LabelWord } from "./label.model";

const ui = phoneLook(labelLook);

/** A word printed small on paper. */
export function Label(props: LabelProps) {
  const picks = labelPicks(props);
  return (
    <View {...ui("frame", picks)}>
      <Text {...ui("word", picks)}>{props.word}</Text>
    </View>
  );
}

/** What something is, in a word each, on a sheet. */
export function Labels({ labels }: { labels: readonly LabelWord[] }) {
  return (
    <View {...ui("row")}>
      {labels.map((label) => (
        <Label key={label.word} {...label} />
      ))}
    </View>
  );
}
