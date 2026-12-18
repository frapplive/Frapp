import { useState } from "react";
import { useWindowDimensions } from "react-native";
import { HOUSE_STATES, type HouseState } from "@repo/validation/house-layout";
import { northfieldHouse } from "@repo/hooks/house-fixtures";
import { House } from "../onboarding/house";
import { faceTint, size } from "../theme";
import { Button } from "../ui/button";
import { Note, Section, Stack } from "./gallery-kit";

const NORTHFIELD = { name: "Northfield" };

/** A made-up member's stable tint, as `avatarTintFor` gives a real one. */
const tintFor = (userId: string) =>
  faceTint[
    [...userId].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) %
      faceTint.length
  ]!;

const STATE_NOTES: Record<HouseState, string> = {
  blueprint: "Blueprint: the founder's empty outline",
  building: "Building: the lights come on",
  lit: "Lit: 30 of 47 are home",
  arriving: "Arriving: your room, a ring and a ripple",
  greyed: "Greyed: an expired invite",
  lightsOn: "Lights on: the sign-in screen's gold house, no one in it yet",
  outline: "Outline: Frapp speaking, before it knows you",
  newFaces: "New faces: back after time away, ringed",
};

const NORTHFIELD_HOUSE = northfieldHouse();
const SEAT_HOUSE = northfieldHouse({ viewer: { seatClassId: "fall-2026" } });
const ONE_CLASS = northfieldHouse({ classes: 1, home: 4, invited: 2 });
const TWELVE_CLASSES = northfieldHouse({ classes: 12, home: 80, invited: 6 });
const CLASSLESS = northfieldHouse({
  classes: 3,
  home: 12,
  classless: 3,
  invited: 2,
});

/**
 * The house of rooms on the phone, in every state the boards draw (#6559),
 * beside web's `gallery-house.tsx` with the same made-up chapter: one
 * class, twelve, members with no class, a seat kept for an invite, and the
 * 47 rooms the frame budget is timed on. Every person is made up.
 */
export function HouseView() {
  const { width } = useWindowDimensions();
  const drawn = width - size.screenInset * 2;
  const [run, setRun] = useState(0);
  return (
    <>
      <Section title="House of rooms">
        <Stack>
          {HOUSE_STATES.map((state) => (
            <Stack key={state}>
              <House
                input={state === "greyed" ? SEAT_HOUSE : NORTHFIELD_HOUSE}
                state={state}
                chapter={NORTHFIELD}
                tintFor={tintFor}
                width={drawn}
              />
              <Note>{STATE_NOTES[state]}</Note>
            </Stack>
          ))}
        </Stack>
      </Section>
      <Section title="House layouts">
        <Stack>
          <House
            input={SEAT_HOUSE}
            state="lit"
            chapter={NORTHFIELD}
            tintFor={tintFor}
            width={drawn}
          />
          <Note>A seat kept for an invite, breathing</Note>
          <House
            input={ONE_CLASS}
            state="lit"
            chapter={NORTHFIELD}
            tintFor={tintFor}
            width={drawn}
          />
          <Note>One class</Note>
          <House
            input={TWELVE_CLASSES}
            state="lit"
            chapter={NORTHFIELD}
            tintFor={tintFor}
            width={drawn}
          />
          <Note>Twelve classes, 80 home</Note>
          <House
            input={CLASSLESS}
            state="lit"
            chapter={NORTHFIELD}
            tintFor={tintFor}
            width={drawn}
          />
          <Note>Members with no class: the unlabelled floor</Note>
        </Stack>
      </Section>
      <Section title="Frame budget">
        <Stack>
          <House
            key={run}
            input={NORTHFIELD_HOUSE}
            state="building"
            chapter={NORTHFIELD}
            tintFor={tintFor}
            width={drawn}
          />
          <Note>
            47 rooms lighting: time it on the slowest phone in the chapter
          </Note>
          <Button
            label="Play again"
            onPress={() => setRun((count) => count + 1)}
          />
        </Stack>
      </Section>
    </>
  );
}
