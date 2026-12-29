import { Text, View } from "react-native";
import { ChapterMark } from "../chapter-mark/chapter-mark.phone";
import { markOf } from "../chapter-mark/chapter-mark.model";
import { phoneLook } from "../look/phone";
import { markRowLook } from "./mark-row.look";
import { marksShown, type MarkRowProps } from "./mark-row.model";

const ui = phoneLook(markRowLook);

/** Chapters side by side. What holds them says their names. */
export function MarkRow({ chapters, shown, size = "small" }: MarkRowProps) {
  const { marks, more } = marksShown(chapters, shown);
  const picks = { size: size === "wide" ? size : undefined } as const;
  return (
    <View
      {...ui("frame", picks)}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {marks.map((chapter, at) => (
        <ChapterMark key={at} {...markOf(chapter)} size={size} />
      ))}
      {more > 0 ? <Text {...ui("more")}>{`+${more}`}</Text> : null}
    </View>
  );
}
