import { useCallback, useEffect, useRef, useState } from "react";
import { useFinishJoining } from "@repo/hooks/use-welcome-flow";
import type { HouseView } from "@repo/house-scene/view";
import { START_WORDS } from "@repo/validation";
import { useBackToClose } from "@/lib/back-to-close";
import type { usePushPrimer } from "@/lib/notifications/use-push-primer";
import { timing } from "../../theme";
import { Button } from "../../ui/button";
import { useFailureToast } from "../../ui/failure-toast";
import { AppAhead } from "../app-ahead";
import { useLeaving } from "../leaving";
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
 *
 * While joining can't be marked as over, the app's gate would only send them
 * back here, so they stay, with that said and a way on.
 */
export function NotificationsStep({
  primer,
  view,
  onDone,
  leavable = false,
}: {
  /** Read by the screen before this one, so the question is there at once. */
  primer: ReturnType<typeof usePushPrimer>;
  /** The chapter's room, with them on its wall. */
  view: HouseView;
  onDone: () => void;
  /** The account's menu is in the corner from the start. */
  leavable?: boolean;
}) {
  const { finish, failure, failed } = useFinishJoining();
  const account = useLeaving();
  const [waitedOut, setWaitedOut] = useState(false);
  const [answered, setAnswered] = useState(false);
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
    if (await finish()) return onDone();
    left.current = false;
  }
  const answer = () => {
    setAnswered(true);
    void leave();
  };
  useFailureToast(failure, {
    track: "notifications-step: finish failed",
    retry: () => void leave(),
  });
  useEffect(() => {
    if (known && !asks) void leave();
    // `leave` holds itself to once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [known, asks]);

  const answering = answered || primer.isRequesting;
  const asking = known && asks && !failed;
  const notNow = () => {
    if (!asking || answering) return;
    void primer.notNow().then((heard) => {
      if (heard) answer();
    });
  };
  // Back is Not now, and holds while there is nothing to answer: going back
  // would leave joining half done.
  const onBack = useRef(notNow);
  useEffect(() => {
    onBack.current = notNow;
  });
  useBackToClose(
    true,
    useCallback(() => onBack.current(), []),
  );
  return (
    <>
      {/* The app is what comes next. */}
      <AppAhead />
      <Stage
        step="notifications"
        label={START_WORDS.notifyTitle}
        view={view}
        menu={leavable || failed ? account.menu : undefined}
      >
        {failed ? (
          <Button
            wide
            variant="main"
            label={START_WORDS.continue}
            pending={!failure}
            onPress={() => void leave()}
          />
        ) : null}
        {asking ? (
          <>
            <Says
              title={START_WORDS.notifyTitle}
              line={START_WORDS.notifyLine}
            />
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
                  if (outcome !== null) answer();
                })
              }
            />
            <Later
              label={START_WORDS.notNow}
              held={answering}
              onPress={notNow}
            />
          </>
        ) : null}
      </Stage>
      {account.dialog}
    </>
  );
}
