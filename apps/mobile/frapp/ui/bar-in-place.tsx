import { Text } from "react-native";
import type { BarLeave } from "./bar";
import type { BarAsks } from "./bar-asks";
import { Button, IconButton } from "./button";
import { SearchField } from "./field";

/**
 * What a screen asks of the bar, drawn where the screen is: for one with no
 * bar over it, as a spec draws. A member never sees it.
 */
export function BarInPlace({
  asks: { main, search, fact, options = [], holds },
  leave,
}: {
  asks: BarAsks;
  leave: BarLeave | null;
}) {
  return (
    <>
      {leave ? (
        <IconButton
          symbol={leave.kind === "back" ? "back" : "close"}
          label={leave.label}
          track={leave.track}
          onPress={leave.onPress}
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
