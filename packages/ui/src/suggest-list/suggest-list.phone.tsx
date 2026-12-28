import { Pressable, View } from "react-native";
import { Face } from "../face/face.phone";
import { colorsOf, phoneLook } from "../look/phone";
import {
  MenuLine,
  menuRow,
  MenuRowList,
  OptionBody,
} from "../menu-row/menu-row.phone";
import { Symbol } from "../symbol/symbol.phone";
import { suggestListLook } from "./suggest-list.look";
import type { SuggestListProps, SuggestRow } from "./suggest-list.model";

type Photo = string | number;
export type PhoneSuggestRow = SuggestRow<Photo>;

const ui = phoneLook(suggestListLook);

/**
 * What is offered as someone types: who an `@` reaches, what a `+` links. It
 * draws no surface of its own, since it stands in the message bar's glass or in
 * the card its form gives it. A tap picks and the keyboard stays up.
 */
export function SuggestList({ label, rows, onPick }: SuggestListProps<Photo>) {
  return (
    <View
      {...ui("list", { by: "touch" })}
      accessibilityRole="list"
      accessibilityLabel={label}
    >
      <MenuRowList typing>
        {rows.flatMap(({ key, ruled, lead, ...said }, index) => [
          // On its own, so the list is cut through a row and never a line.
          ...(ruled ? [<MenuLine key={`${key}-line`} />] : []),
          <Pressable
            key={key}
            {...menuRow(said)}
            accessibilityRole="button"
            accessibilityLabel={[said.label, said.detail, said.after]
              .filter(Boolean)
              .join(", ")}
            onPress={() => onPick(index)}
          >
            <OptionBody {...said} lead={<Lead of={lead} name={said.label} />} />
          </Pressable>,
        ])}
      </MenuRowList>
    </View>
  );
}

function Lead({ of, name }: { of: PhoneSuggestRow["lead"]; name: string }) {
  if (!of) return null;
  if ("face" in of) return <Face {...of.face} name={name} size="small" />;
  const glyph = ui("glyph");
  return (
    <View {...glyph}>
      <Symbol
        name={of.symbol}
        size="small"
        tint={of.tint ?? colorsOf(glyph).color}
      />
    </View>
  );
}
