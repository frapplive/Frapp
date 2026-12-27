"use client";

import type { RushSignupCode } from "@repo/hooks/rush-signups";
import { cn } from "../ui/cn";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { FormCodeCard } from "./form-code";

/** One code opened beside Sign-ups, named for the place it is for. */
export function CodePane({
  code,
  onClose,
  back,
}: {
  code: RushSignupCode;
  onClose: () => void;
  back?: { to: string; onBack: () => void };
}) {
  return (
    <Pane width={back ? "fill" : "side"} aria-label={code.name}>
      <PaneHeader
        title={code.name}
        compact
        back={back}
        onClose={back ? undefined : onClose}
      />
      <PaneBody>
        <div
          className={cn(
            "fr:pt-1 fr:pb-6",
            back && "fr:mx-auto fr:max-w-side-pane",
          )}
        >
          <FormCodeCard name={code.name} path={code.path} labelId={code.id} />
        </div>
      </PaneBody>
    </Pane>
  );
}
