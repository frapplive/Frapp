import { AtInset } from "@repo/ui/phone/edge";
import {
  FindAdd,
  FindCard,
  FindPill,
  FindRow,
  FindWords,
  Opens,
} from "@repo/ui/phone/find-card";
import { findCardStates } from "@repo/ui/states/find-card";
import { FrappLockup } from "@repo/ui/phone/frapp-lockup";
import { frappLockupStates } from "@repo/ui/states/frapp-lockup";
import { InviteCard } from "@repo/ui/phone/invite-card";
import { inviteCardStates } from "@repo/ui/states/invite-card";
import { Later } from "@repo/ui/phone/start-later";
import { startLaterStates } from "@repo/ui/states/start-later";
import { MadeRows } from "@repo/ui/phone/made-rows";
import { madeRowsStates } from "@repo/ui/states/made-rows";
import { Refused } from "@repo/ui/phone/refused";
import { refusedStates } from "@repo/ui/states/refused";
import { View } from "react-native";
import { Note, Section, Stack } from "./gallery-kit";

/** What the screens before the app are made of. */
export function Start() {
  return (
    <Section title="Before the app">
      <AtInset>
        <Stack>
          {Object.entries(frappLockupStates).map(([state, lockup]) => (
            <View key={state}>
              <FrappLockup {...lockup} />
              <Note>{`its crest and name: ${state}`}</Note>
            </View>
          ))}
          {Object.entries(madeRowsStates).map(([state, made]) => (
            <View key={state}>
              <MadeRows {...made} />
              <Note>{`what is being made: ${state}`}</Note>
            </View>
          ))}
          {Object.entries(startLaterStates).map(([state, later]) => (
            <View key={state}>
              <Later {...later} onPress={() => {}} />
              <Note>{`later: ${state}`}</Note>
            </View>
          ))}
          {Object.entries(refusedStates).map(([state, refused]) => (
            <View key={state}>
              <Refused {...refused} />
              <Note>{`refused: ${state}`}</Note>
            </View>
          ))}
          {Object.entries(inviteCardStates).map(([state, card]) => (
            <View key={state}>
              <InviteCard {...card} />
              <Note>{`an invite link: ${state}`}</Note>
            </View>
          ))}
          <FindCard
            foot={
              <FindAdd
                track="gallery: add"
                label="Add Omega Tau"
                ruled
                onPress={() => {}}
              />
            }
          >
            {Object.entries(findCardStates).map(
              ([state, { words, pill }], at) => (
                <FindRow
                  key={state}
                  track="gallery: a line"
                  label={state}
                  ruled={at > 0}
                  onPress={() => {}}
                >
                  <FindWords {...words} />
                  {pill ? <FindPill label={pill} /> : <Opens />}
                </FindRow>
              ),
            )}
          </FindCard>
          <Note>what a search found, and adding what was typed</Note>
        </Stack>
      </AtInset>
    </Section>
  );
}
