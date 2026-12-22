"use client";

import { useState } from "react";
import { HOUSE_SAMPLES } from "@repo/hooks/house-samples";
import { House } from "../onboarding/house";
import { Button } from "../ui/button";
import { Sample, Samples } from "./gallery-kit";

const NORTHFIELD = { name: "Northfield" };

/** The chapter house (#8609) in every state; Play again relights them all. */
export function HouseSection() {
  const [run, setRun] = useState(0);
  return (
    <div className="fr:flex fr:flex-col fr:gap-6">
      <div>
        <Button
          variant="quiet"
          size="small"
          onClick={() => setRun((count) => count + 1)}
        >
          Play again
        </Button>
      </div>
      <Samples key={run}>
        {HOUSE_SAMPLES.map(({ label, state, counts }) => (
          <Sample key={label} label={label}>
            <House counts={counts} state={state} chapter={NORTHFIELD} />
          </Sample>
        ))}
      </Samples>
    </div>
  );
}
