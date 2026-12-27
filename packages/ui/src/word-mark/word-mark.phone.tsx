import { Text } from "react-native";
import { HoverWord } from "../hover-word/hover-word.phone";
import { colorsOf, phoneLook } from "../look/phone";
import { useOnPlate } from "../stands-on/stands-on";
import { StatusGlyph } from "../status/status.phone";
import { Symbol } from "../symbol/symbol.phone";
import { wordMarkLook } from "./word-mark.look";
import {
  aboutMark,
  type AboutMarkProps,
  factSymbol,
  type FactSymbolProps,
  lockMark,
  type LockMarkProps,
  statusSymbol,
  type StatusSymbolProps,
  type WordMark as Mark,
} from "./word-mark.model";

const ui = phoneLook(wordMarkLook);

export function WordMark({ is }: { is: Mark }) {
  const { symbol, size, status, label, tone, ...said } = is;
  const side = useOnPlate() ?? undefined;
  return (
    <HoverWord {...said} {...ui("mark", { shape: label ? "worded" : "round" })}>
      {status ? <StatusGlyph status={status} /> : null}
      {symbol ? (
        <Symbol
          name={symbol}
          size={size}
          tint={colorsOf(ui("ink", { tone, side })).color}
        />
      ) : null}
      {label ? <Text {...ui("label", { tone })}>{label}</Text> : null}
    </HoverWord>
  );
}

export const AboutMark = (props: AboutMarkProps) => (
  <WordMark is={aboutMark(props)} />
);
export const LockMark = (props: LockMarkProps) => (
  <WordMark is={lockMark(props)} />
);
export const FactSymbol = (props: FactSymbolProps) => (
  <WordMark is={factSymbol(props)} />
);
export const StatusSymbol = (props: StatusSymbolProps) => (
  <WordMark is={statusSymbol(props)} />
);
