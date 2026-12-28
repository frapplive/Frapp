"use client";

import { IconButton } from "../icon-button/icon-button.web";
import { webLook } from "../look/web";
import { LineAction } from "../message-line/message-line.web";
import { Symbol } from "../symbol/symbol.web";
import type { NoteBarLook } from "./note-bar.look";
import type { NoteBarProps } from "./note-bar.model";

const uiClass = webLook<NoteBarLook>("note-bar");

/** What a screen has to say over its message box, and the press for each. */
export function NoteBar({ label, lines, dismiss }: NoteBarProps) {
  return (
    <section
      aria-label={label}
      className={uiClass("frame", { on: "page" }, "fr:pl-3.5")}
    >
      <div className={uiClass("lines")}>
        {lines.map(({ symbol, says, action }, index) => (
          <div
            key={says}
            className={uiClass("line", { line: index ? "next" : undefined })}
          >
            <Symbol name={symbol} size="small" />
            <p className={uiClass("says")}>{says}</p>
            <LineAction {...action} />
          </div>
        ))}
      </div>
      <IconButton
        symbol="close"
        size="small"
        label={dismiss.label}
        onClick={dismiss.onPress}
      />
    </section>
  );
}
