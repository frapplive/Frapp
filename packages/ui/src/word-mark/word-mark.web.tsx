"use client";

import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { hoverWordRead } from "../hover-word/hover-word.model";
import { HoverWord } from "../hover-word/hover-word.web";
import { webLook } from "../look/web";
import { PLATE_FOCUS_CLASSES, useOnPlate } from "../stands-on/stands-on.web";
import { StatusGlyph } from "../status/status.web";
import { Symbol } from "../symbol/symbol.web";
import type { WordMarkLook } from "./word-mark.look";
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

const uiClass = webLook<WordMarkLook>("word-mark");

const PLACE_CLASS = `fr:inline-flex fr:shrink-0 fr:cursor-default ${REACH_CLASS}`;

export function WordMark({ is }: { is: Mark }) {
  const { word, detail, verbatim, symbol, size, status, label, tone } = is;
  const side = useOnPlate() ?? undefined;
  const focusClass = side ? PLATE_FOCUS_CLASSES[side] : FOCUS_CLASS;
  return (
    <HoverWord word={word} detail={detail} verbatim={verbatim}>
      <button
        type="button"
        aria-label={hoverWordRead({ word, detail })}
        data-status={status}
        className={uiClass(
          "mark",
          { shape: label ? "worded" : "round" },
          `${PLACE_CLASS} ${focusClass}`,
        )}
      >
        {status ? <StatusGlyph status={status} /> : null}
        {symbol ? (
          <Symbol
            name={symbol}
            size={size}
            className={uiClass("ink", { tone, side })}
          />
        ) : null}
        {label ? (
          <span aria-hidden="true" className={uiClass("label", { tone })}>
            {label}
          </span>
        ) : null}
      </button>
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
