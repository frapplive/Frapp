import type { ReactNode } from "react";
import { Pane } from "../ui/pane";
import { Window } from "../ui/window";

/**
 * What a gate draws on: the window with one small pane in its middle, and
 * none of the app around it. A gate stands in front of every page, so it
 * shows no sidebar and no chapter's colour. (While the gate is still waiting
 * on its reads, `AppFrame` stands there instead.)
 */
export function GateFrame({
  label,
  children,
}: {
  /** What this page is, for a screen reader: "Terms". */
  label: string;
  children: ReactNode;
}) {
  return (
    <Window className="fr:items-center fr:justify-center">
      <Pane
        width="fill"
        aria-label={label}
        className="fr:max-h-full fr:w-dialog fr:max-w-full fr:flex-none fr:gap-5 fr:overflow-y-auto fr:p-7"
      >
        {children}
      </Pane>
    </Window>
  );
}
