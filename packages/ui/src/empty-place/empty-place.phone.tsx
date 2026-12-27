import { useTakeMainAction } from "@repo/hooks/main-action";
import { size } from "@repo/theme/phone";
import { CLEAR_SEARCH, nothingMatchesLine } from "@repo/validation";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Button } from "../button/button.phone";
import { EmptyArt } from "../empty-art/empty-art.phone";
import { phoneLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { emptyPlaceLook } from "./empty-place.look";
import {
  CLEAR_TRACK,
  emptyPlace,
  type EmptyPlaceProps,
  type NothingFoundProps,
  PICTURE_TRACK,
} from "./empty-place.model";

const ui = phoneLook(emptyPlaceLook);

/**
 * An empty place (#9088): its own picture with the missing piece outlined in
 * gold, one line, and the button that adds the first one. What each place
 * shows is `EMPTY_PLACES`.
 *
 * Without `onAdd` there is no button and no + in the picture. A tap on the
 * picture does what the button does. While a screen shows one with a button,
 * the bar's main button steps aside (`main-action.ts`).
 *
 * What went wrong, is gone, or isn't this person's stays an `EmptyLine`.
 */
export function EmptyPlace(place: EmptyPlaceProps) {
  const { onAdd, unmet, also } = place;
  const { art, line, kind, add, pressed, takesMain } = emptyPlace(place);
  useTakeMainAction(takesMain);

  const drawn = (
    <EmptyArt
      name={art}
      plus={add !== null}
      width={kind ? size.emptyArtRowPhone : size.emptyArtPhone}
    />
  );
  const button = add ? (
    <Button
      variant={kind ? "quiet" : "main"}
      size={kind ? "small" : "large"}
      symbol="plus"
      label={add}
      track={add}
      unmet={unmet}
      onPress={() => onAdd?.()}
    />
  ) : null;
  const frame = ui("frame", { kind });
  const buttons = ui("buttons");
  return (
    <View {...frame} style={[frame.style, kind ? styles.row : styles.page]}>
      {pressed ? (
        // The button beside it says the same to a screen reader.
        <Pressable
          {...pressTag(PICTURE_TRACK)}
          accessible={false}
          importantForAccessibility="no"
          onPress={() => onAdd?.()}
        >
          {drawn}
        </Pressable>
      ) : (
        drawn
      )}
      <Text {...ui(kind ? "line" : "title")}>{line}</Text>
      {button || also ? (
        <View {...buttons} style={[buttons.style, kind && styles.after]}>
          {button}
          {also}
        </View>
      ) : null}
    </View>
  );
}

/** A screen's search that found nothing: what was typed, and the way back. */
export function NothingFound({
  query,
  line = nothingMatchesLine(query),
  label = CLEAR_SEARCH,
  onClear,
  also,
}: NothingFoundProps) {
  return (
    <EmptyPlace
      place="search"
      line={line}
      also={
        <>
          {onClear ? (
            <Button track={CLEAR_TRACK} label={label} onPress={onClear} />
          ) : null}
          {also}
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: size.screenInset },
  row: { paddingHorizontal: size.controlInset },
  after: { marginLeft: "auto" },
});
