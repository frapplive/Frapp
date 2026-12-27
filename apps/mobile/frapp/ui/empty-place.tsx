import {
  CLEAR_SEARCH,
  EMPTY_PLACES,
  nothingMatchesLine,
  type EmptyPlaceName,
} from "@repo/validation";
import { useTakeMainAction } from "@repo/hooks/main-action";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { color, size, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { EmptyArt } from "./empty-art";
import { pressTag } from "@repo/ui/phone/press-name";

/**
 * An empty place (#9088): its own picture with the missing piece outlined in
 * gold, one line, and the button that adds the first one. What each place
 * shows is `EMPTY_PLACES`, shared with web's twin
 * (`apps/web/frapp/ui/empty-place.tsx`).
 *
 * Pass `onAdd` only for someone who can add it: without it there is no button
 * and no + in the picture. A tap on the picture does what the button does.
 * While a screen shows one with a button, the bar's main button steps
 * aside (`main-action.ts`).
 *
 * What went wrong, is gone, or isn't this person's stays an `EmptyLine`.
 */
export function EmptyPlace({
  place,
  line,
  onAdd,
  unmet = null,
  also,
}: {
  place: EmptyPlaceName;
  /** In place of the place's own line: a search's, which names what was typed. */
  line?: string;
  onAdd?: () => void;
  /** Why it can't be added right now, as `Button` takes it. */
  unmet?: string | null;
  /** What stands beside the button: a second way in, or the way back. */
  also?: ReactNode;
}) {
  const shown = EMPTY_PLACES[place];
  const add = "add" in shown ? shown.add : undefined;
  const row = "row" in shown;
  const adds = add !== undefined && onAdd !== undefined;
  useTakeMainAction(adds && !row);

  const art = (
    <EmptyArt
      name={shown.art}
      plus={adds}
      width={row ? size.emptyArtRowPhone : size.emptyArtPhone}
    />
  );
  const picture =
    adds && unmet === null ? (
      // The button beside it says the same to a screen reader.
      <Pressable
        {...pressTag("Empty place picture")}
        accessible={false}
        importantForAccessibility="no"
        onPress={() => onAdd()}
      >
        {art}
      </Pressable>
    ) : (
      art
    );
  const button = adds ? (
    <Button
      variant={row ? "quiet" : "main"}
      size={row ? "small" : "large"}
      symbol="plus"
      label={add}
      track={add}
      unmet={unmet}
      onPress={() => onAdd()}
    />
  ) : null;

  return (
    <View style={row ? styles.row : styles.page}>
      {picture}
      <Text style={row ? styles.rowLine : styles.pageLine}>
        {line ?? shown.line}
      </Text>
      {button || also ? (
        <View style={row ? styles.rowButtons : styles.buttons}>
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
}: {
  query: string;
  /** In place of naming the query, for a list a filter may have emptied. */
  line?: string;
  /** The way back's words, where it clears more than the search. */
  label?: string;
  /** The way back. Left out where the page's own controls are it. */
  onClear?: () => void;
  also?: ReactNode;
}) {
  return (
    <EmptyPlace
      place="search"
      line={line}
      also={
        <>
          {onClear ? (
            <Button
              track="Nothing found: way back"
              label={label}
              onPress={onClear}
            />
          ) : null}
          {also}
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  page: {
    alignItems: "center",
    gap: space[4],
    paddingHorizontal: size.screenInset,
    paddingVertical: space[12],
  },
  pageLine: { ...text("heading"), color: color.text, textAlign: "center" },
  buttons: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: space[2],
  },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space[3],
    rowGap: space[2],
    paddingHorizontal: size.controlInset,
    paddingVertical: space[2],
  },
  // A small phone, or large text, puts the button under the words.
  rowLine: {
    ...text("body"),
    color: color.text,
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: size.emptyLine,
  },
  rowButtons: { flexDirection: "row", gap: space[2], marginLeft: "auto" },
});
