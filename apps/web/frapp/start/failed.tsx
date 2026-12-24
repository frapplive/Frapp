"use client";

import { START_WORDS } from "@repo/validation";
import { Button } from "../ui/button";
import { Says } from "./words";

/** In a step's place, when what it needs couldn't be read. */
export function Failed({
  title,
  line,
  retrying,
  retry,
}: {
  title: string;
  line: string | null;
  retrying: boolean;
  retry: () => void;
}) {
  return (
    <>
      <Says title={title} line={line} />
      <Button
        variant="main"
        className="fr:w-full"
        pending={retrying}
        onClick={retry}
      >
        {START_WORDS.tryAgain}
      </Button>
    </>
  );
}
