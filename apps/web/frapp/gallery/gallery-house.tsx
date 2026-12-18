"use client";

import { useState } from "react";
import { HOUSE_STATES, type HouseState } from "@repo/validation/house-layout";
import { northfieldHouse } from "@repo/hooks/house-fixtures";
import { faceTint } from "@repo/theme/tokens";
import { House } from "../onboarding/house";
import { Button } from "../ui/button";
import { Sample, Samples } from "./gallery-kit";

const NORTHFIELD = { name: "Northfield" };

/** A made-up member's stable tint, as `avatarTintFor` gives a real one. */
const tintFor = (userId: string) =>
  faceTint[
    [...userId].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) %
      faceTint.length
  ]!;

const STATE_LABELS: Record<HouseState, string> = {
  blueprint: "blueprint: the founder's empty outline",
  building: "building: the lights come on",
  lit: "lit: 30 of 47 are home",
  arriving: "arriving: your room, a ring and a ripple",
  greyed: "greyed: an expired invite",
  lightsOn: "lightsOn: the sign-in screen's gold house, no one in it yet",
  outline: "outline: Frapp speaking, before it knows you",
  newFaces: "newFaces: back after time away, new faces ringed",
};

const WIDTH = 300;

/**
 * The house of rooms in every state the boards draw (#6559), and the chapters
 * that test its layout: one class, twelve, a member with no class, a seat
 * kept for someone holding an invite, and the 47 rooms the frame budget is
 * measured on. Every person is made up (`house-fixtures`).
 */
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
const NO_TINTS = northfieldHouse({ classes: 3, home: 10, invited: 0 });

export function HouseSection() {
  const northfield = NORTHFIELD_HOUSE;
  return (
    <div className="fr:flex fr:flex-col fr:gap-6">
      <Samples>
        {HOUSE_STATES.map((state) => (
          <Sample key={state} label={STATE_LABELS[state]}>
            <House
              input={state === "greyed" ? SEAT_HOUSE : northfield}
              state={state}
              chapter={NORTHFIELD}
              tintFor={tintFor}
              width={WIDTH}
            />
          </Sample>
        ))}
      </Samples>
      <Samples>
        <Sample label="a seat kept for an invite, breathing">
          <House
            input={SEAT_HOUSE}
            state="lit"
            chapter={NORTHFIELD}
            tintFor={tintFor}
            width={WIDTH}
          />
        </Sample>
        <Sample label="one class">
          <House
            input={ONE_CLASS}
            state="lit"
            chapter={NORTHFIELD}
            tintFor={tintFor}
            width={WIDTH}
          />
        </Sample>
        <Sample label="twelve classes, 80 home">
          <House
            input={TWELVE_CLASSES}
            state="lit"
            chapter={NORTHFIELD}
            tintFor={tintFor}
            width={WIDTH}
          />
        </Sample>
        <Sample label="members with no class: the unlabelled floor">
          <House
            input={CLASSLESS}
            state="lit"
            chapter={NORTHFIELD}
            tintFor={tintFor}
            width={WIDTH}
          />
        </Sample>
        <Sample label="no photos, no tints: initials on the bare face">
          <House
            input={NO_TINTS}
            state="lit"
            chapter={NORTHFIELD}
            width={WIDTH}
          />
        </Sample>
      </Samples>
      <BudgetHouse />
    </div>
  );
}

/**
 * The house the frame budget is measured on: Northfield's 47 rooms lighting,
 * replayed on its own so a replay re-renders this house alone.
 */
function BudgetHouse() {
  const [run, setRun] = useState(0);
  return (
    <Sample label="47 rooms lighting, the frame budget's house" stack>
      <div data-house-budget="">
        <House
          key={run}
          input={NORTHFIELD_HOUSE}
          state="building"
          chapter={NORTHFIELD}
          tintFor={tintFor}
        />
      </div>
      <div>
        <Button
          variant="quiet"
          size="small"
          onClick={() => setRun((count) => count + 1)}
        >
          Play again
        </Button>
      </div>
    </Sample>
  );
}
