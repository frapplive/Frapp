import { AskSteps } from "@repo/ui/phone/ask-steps";
import { askStepsStates } from "@repo/ui/states/ask-steps";
import { AskSuggestion } from "@repo/ui/phone/ask-suggestion";
import { askSuggestionStates } from "@repo/ui/states/ask-suggestion";
import { ChannelTurn } from "@repo/ui/phone/channel-turn";
import { channelTurnStates } from "@repo/ui/states/channel-turn";
import { DoneLink } from "@repo/ui/phone/done-link";
import { doneLinkStates } from "@repo/ui/states/done-link";
import { AtInset } from "@repo/ui/phone/edge";
import { IntelligenceMark } from "@repo/ui/phone/intelligence-mark";
import { intelligenceMarkStates } from "@repo/ui/states/intelligence-mark";
import { LinkPicture } from "@repo/ui/phone/link-picture";
import { linkPictureStates } from "@repo/ui/states/link-picture";
import { Symbol } from "@repo/ui/phone/symbol";
import { color } from "@repo/theme/phone";
import { View } from "react-native";
import { Note, Section, Stack } from "./gallery-kit";

const turn = askStepsStates["two kinds read"]!;

/** What a conversation with Frapp Intelligence is made of. */
export function Intelligence() {
  return (
    <Section title="Frapp Intelligence">
      <AtInset>
        <Stack>
          {Object.entries(intelligenceMarkStates).map(([state, mark]) => (
            <View key={state}>
              <IntelligenceMark {...mark} />
              <Note>{`its name: ${state}`}</Note>
            </View>
          ))}
          {Object.entries(askSuggestionStates).map(([state, suggestion]) => (
            <View key={state}>
              <AskSuggestion {...suggestion} onPress={() => {}} />
              <Note>{`something to ask: ${state}`}</Note>
            </View>
          ))}
          {Object.entries(askStepsStates).map(([state, steps]) => (
            <View key={state}>
              <AskSteps {...steps} />
              <Note>{`what it is doing: ${state}`}</Note>
            </View>
          ))}
          {Object.entries(channelTurnStates).map(([state, { dismissable }]) => (
            <View key={state}>
              <ChannelTurn onDismiss={dismissable ? () => {} : undefined}>
                <AskSteps {...turn} />
              </ChannelTurn>
              <Note>{`a turn in a channel: ${state}`}</Note>
            </View>
          ))}
          {Object.entries(doneLinkStates).map(([state, link]) => (
            <View key={state}>
              <DoneLink {...link} onPress={() => {}} />
              <Note>{`done with: ${state}`}</Note>
            </View>
          ))}
          {Object.entries(linkPictureStates).map(([state, { src }]) => (
            <View key={state}>
              <LinkPicture
                src={src}
                mark={<Symbol name="link" tint={color.text} />}
              />
              <Note>{`a link leads with: ${state}`}</Note>
            </View>
          ))}
        </Stack>
      </AtInset>
    </Section>
  );
}
