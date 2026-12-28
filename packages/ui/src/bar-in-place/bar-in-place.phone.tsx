import { Text } from "react-native";
import { CONTROL_WORDS } from "@repo/validation";
import type { BarAsks } from "../bar-asks/bar-asks.phone";
import { Button } from "../button/button.phone";
import { IconButton } from "../icon-button/icon-button.phone";
import { SearchField } from "../field/field.phone";

/**
 * What a screen asks of the bar, drawn where the screen is: for one with no
 * bar over it, as a spec draws. A member never sees it.
 */
export function BarInPlace({
  asks: { main, search, fact, options = [], holds, onCancel },
}: {
  asks: BarAsks;
}) {
  return (
    <>
      {onCancel ? (
        <IconButton
          symbol="close"
          label={CONTROL_WORDS.cancel}
          track="Cancel"
          onPress={onCancel}
        />
      ) : null}
      {holds}
      {search ? <SearchField {...search} /> : null}
      {fact ? <Text>{fact.title}</Text> : null}
      {fact?.meta ? <Text>{fact.meta}</Text> : null}
      {options.map((option) => (
        <Button
          key={option.track ?? option.label}
          {...option}
          track={option.track ?? option.label}
        />
      ))}
      {main ? (
        <Button variant="main" {...main} track={main.track ?? main.label} />
      ) : null}
    </>
  );
}
