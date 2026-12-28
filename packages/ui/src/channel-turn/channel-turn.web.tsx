"use client";

import { ASK_COPY } from "@repo/validation";
import { Crest } from "../crest/crest.web";
import { IconButton } from "../icon-button/icon-button.web";
import { IntelligenceMark } from "../intelligence-mark/intelligence-mark.web";
import { webLook } from "../look/web";
import { Symbol } from "../symbol/symbol.web";
import type { ChannelTurnLook } from "./channel-turn.look";
import {
  CHANNEL_TURN_LABEL,
  type ChannelTurnProps,
} from "./channel-turn.model";

const uiClass = webLook<ChannelTurnLook>("channel-turn");

/** What Frapp answered in a channel, to the one who asked. */
export function ChannelTurn({ children, onDismiss }: ChannelTurnProps) {
  return (
    <article aria-label={CHANNEL_TURN_LABEL} className={uiClass("frame")}>
      <header className={uiClass("head")}>
        <div className={uiClass("names")}>
          <p className={uiClass("name", {}, "fr:m-0")}>
            <Crest />
            <IntelligenceMark />
          </p>
          <p className={uiClass("only", {}, "fr:m-0")}>
            <Symbol name="lock" size="small" />
            <span className={uiClass("onlyWords")}>{ASK_COPY.only_you}</span>
          </p>
        </div>
        {onDismiss ? (
          <IconButton
            symbol="close"
            size="small"
            label={ASK_COPY.dismiss}
            onClick={onDismiss}
          />
        ) : null}
      </header>
      {children}
    </article>
  );
}
