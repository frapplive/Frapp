"use client";

import { AskSteps } from "@repo/ui/web/ask-steps";
import { askStepsStates } from "@repo/ui/states/ask-steps";
import { AskSuggestion } from "@repo/ui/web/ask-suggestion";
import { askSuggestionStates } from "@repo/ui/states/ask-suggestion";
import { ChannelTurn } from "@repo/ui/web/channel-turn";
import { channelTurnStates } from "@repo/ui/states/channel-turn";
import { DoneLink } from "@repo/ui/web/done-link";
import { doneLinkStates } from "@repo/ui/states/done-link";
import { IntelligenceMark } from "@repo/ui/web/intelligence-mark";
import { intelligenceMarkStates } from "@repo/ui/states/intelligence-mark";
import { LinkPicture } from "@repo/ui/web/link-picture";
import { linkPictureStates } from "@repo/ui/states/link-picture";
import { Symbol } from "@repo/ui/web/symbol";
import { Sample, Samples } from "./gallery-kit";

const turn = askStepsStates["two kinds read"]!;

/** What a conversation with Frapp Intelligence is made of. */
export function Intelligence() {
  return (
    <Samples>
      {Object.entries(intelligenceMarkStates).map(([state, mark]) => (
        <Sample key={state} label={`its name: ${state}`}>
          <IntelligenceMark {...mark} />
        </Sample>
      ))}
      {Object.entries(askSuggestionStates).map(([state, suggestion]) => (
        <Sample key={state} stack label={`something to ask: ${state}`}>
          <div className="fr:w-full">
            <AskSuggestion {...suggestion} onClick={() => {}} />
          </div>
        </Sample>
      ))}
      {Object.entries(askStepsStates).map(([state, steps]) => (
        <Sample key={state} stack label={`what it is doing: ${state}`}>
          <AskSteps {...steps} />
        </Sample>
      ))}
      {Object.entries(channelTurnStates).map(([state, { dismissable }]) => (
        <Sample key={state} stack label={`a turn in a channel: ${state}`}>
          <div className="fr:w-full">
            <ChannelTurn onDismiss={dismissable ? () => {} : undefined}>
              <AskSteps {...turn} />
            </ChannelTurn>
          </div>
        </Sample>
      ))}
      {Object.entries(doneLinkStates).map(([state, link]) => (
        <Sample key={state} label={`done with: ${state}`}>
          <DoneLink {...link} href="#" />
        </Sample>
      ))}
      {Object.entries(linkPictureStates).map(([state, { src }]) => (
        <Sample key={state} label={`a link leads with: ${state}`}>
          <LinkPicture src={src} mark={<Symbol name="link" size="regular" />} />
        </Sample>
      ))}
    </Samples>
  );
}
