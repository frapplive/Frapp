"use client";

import { useEffect } from "react";
import { useFinishJoining } from "@repo/hooks/use-welcome-flow";
import type { HouseView } from "@repo/house-scene/view";
import { START_WORDS } from "@repo/validation";
import { Button } from "../../ui/button";
import { useFailureToast } from "../../ui/failure-toast";
import { useOwnEmail } from "../gate/own-email";
import { useLeaving } from "../leaving";
import { Stage } from "../stage";

/**
 * They are in, and on the wall. The web asks nothing more of anyone, so joining
 * is marked done and the app opens. While it can't be marked, the app's gate
 * would only send them back here, so they stay, with that said and a way on.
 */
export function FinishStep({
  view,
  ready = true,
  onIn,
}: {
  view: HouseView;
  /** Nothing else is waited for. */
  ready?: boolean;
  /** The app can open. */
  onIn: () => void;
}) {
  const { finish, finished, failure, failed } = useFinishJoining();
  const leaving = useLeaving(useOwnEmail());
  useFailureToast(failure, {
    track: "finish-step: failed",
    retry: () => void finish(),
  });
  useEffect(() => void finish(), [finish]);
  const opens = finished && ready;
  useEffect(() => {
    if (opens) onIn();
    // Once, as it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opens]);
  return (
    <Stage
      step="joined"
      label={START_WORDS.brand}
      view={view}
      browserBack="stay"
      menu={failed ? leaving.menu : undefined}
      layers={leaving.dialog}
    >
      {failed ? (
        <Button
          variant="main"
          className="fr:w-full"
          pending={!failure}
          onClick={() => void finish()}
        >
          {START_WORDS.continue}
        </Button>
      ) : null}
    </Stage>
  );
}
