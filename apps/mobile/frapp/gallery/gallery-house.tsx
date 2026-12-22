import { useState } from "react";
import { useWindowDimensions } from "react-native";
import { HOUSE_SAMPLES } from "@repo/hooks/house-samples";
import { House } from "../onboarding/house";
import { size } from "../theme";
import { Button } from "../ui/button";
import { Note, Section, Stack } from "./gallery-kit";

const NORTHFIELD = { name: "Northfield" };

/** The chapter house (#8609) in every state; Play again relights them all. */
export function HouseView() {
  const { width } = useWindowDimensions();
  const [run, setRun] = useState(0);
  return (
    <Section title="Chapter house">
      <Button label="Play again" onPress={() => setRun((count) => count + 1)} />
      <Stack key={run}>
        {HOUSE_SAMPLES.map(({ label, state, counts }) => (
          <Stack key={label}>
            <House
              counts={counts}
              state={state}
              chapter={NORTHFIELD}
              width={width - size.screenInset * 2}
            />
            <Note>{label}</Note>
          </Stack>
        ))}
      </Stack>
    </Section>
  );
}
