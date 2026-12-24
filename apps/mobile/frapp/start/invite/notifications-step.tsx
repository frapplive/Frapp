import { useEffect, useRef, useState } from "react";
import { useFinishJoining } from "@repo/hooks/use-welcome-flow";
import type { HouseView } from "@repo/house-scene/view";
import { START_WORDS } from "@repo/validation";
import type { usePushPrimer } from "@/lib/notifications/use-push-primer";
import { timing } from "../../theme";
import { Button } from "../../ui/button";
import { Stage } from "../stage";
import { Later, Says } from "../words";

/**
 * Notifications, asked once they are in (`usePushPrimer`): Turn on shows the
 * phone's own question, or opens its settings where it can't ask any more, and
 * Not now is remembered, since Chat may ask again some days later.
 *
 * It is the last thing a phone asks, so leaving it is what ends joining
 * (#5815), whatever was answered. A phone that can't be asked, or has them on
 * already, isn't: the step passes by itself, and ends joining all the same.
 */
export function NotificationsStep({
  primer,
  view,
  onDone,
}: {
  /** Read by the screen before this one, so the question is there at once. */
  primer: ReturnType<typeof usePushPrimer>;
  /** The chapter's room, with them on its wall. */
  view: HouseView;
  onDone: () => void;
}) {
  const finish = useFinishJoining();
  const [waitedOut, setWaitedOut] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const left = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => setWaitedOut(true), timing.pushAskWait);
    return () => clearTimeout(timer);
  }, []);
  const known = primer.ready || waitedOut;
  // Asked, too, when the phone never said: the press finds out.
  const asks = primer.showPrimer || (waitedOut && !primer.ready);

  async function leave() {
    if (left.current) return;
    left.current = true;
    setLeaving(true);
    await finish();
    onDone();
  }
  useEffect(() => {
    if (known && !asks) void leave();
    // `leave` holds itself to once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [known, asks]);

  const answering = leaving || primer.isRequesting;
  return (
    <Stage step="notifications" label={START_WORDS.notifyTitle} view={view}>
      {known && asks ? (
        <>
          <Says title={START_WORDS.notifyTitle} line={START_WORDS.notifyLine} />
          <Button
            wide
            variant="main"
            label={
              primer.action === "settings"
                ? START_WORDS.openSettings
                : START_WORDS.notifyOn
            }
            pending={answering}
            onPress={() =>
              void primer.turnOn().then((outcome) => {
                if (outcome !== null) void leave();
              })
            }
          />
          <Later
            label={START_WORDS.notNow}
            held={answering}
            onPress={() =>
              void primer.notNow().then((answered) => {
                if (answered) void leave();
              })
            }
          />
        </>
      ) : null}
    </Stage>
  );
}
