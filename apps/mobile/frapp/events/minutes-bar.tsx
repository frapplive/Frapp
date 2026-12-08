import { useState } from "react";
import { useRouter } from "expo-router";
import { MINUTES_BAR_WORDS, useMinutesBar } from "@repo/hooks/meeting-capture";
import type { EventPage } from "@repo/hooks/event-page";
import { MinutesStartError, useStartMinutes } from "@repo/hooks/start-minutes";
import { errorCopy } from "@repo/hooks/error-copy";
import { recordingPath } from "../shell/places";
import { ActionBar } from "../ui/action-bar";
import { Button } from "../ui/button";
import { toast } from "../ui/toast";

type Ready = Extract<EventPage, { status: "ready" }>;

/**
 * The Minutes bar at the foot of a meeting's screen while it is on
 * (cutover 3B8, #7282; R7Phones 5): "Minutes · Nobody yet", or who is
 * writing them, with Write and Record. `useMinutesBar`
 * (`@repo/hooks/meeting-capture`) says when it shows and what it says.
 *
 * Both start the minutes on this meeting, or open the draft already on it
 * that this officer may write in. Write opens today's minutes screen by its
 * path until the new editor (3B6, #7288) is built; Record opens the new
 * recording screen and asks the recording notice at once.
 */
export function useMinutesBarElement(page: Ready | null) {
  const router = useRouter();
  const bar = useMinutesBar(page);
  const minutes = useStartMinutes();
  const [going, setGoing] = useState<"write" | "record" | null>(null);
  if (!page || !bar) return undefined;

  async function minutesId(): Promise<string | null> {
    if (bar?.draftId) return bar.draftId;
    try {
      const started = await minutes.start({
        kind: "event",
        event: { id: page!.event.id, name: page!.event.name },
      });
      return started.id;
    } catch (error) {
      toast({
        line:
          error instanceof MinutesStartError
            ? error.message
            : errorCopy(error),
      });
      return null;
    }
  }

  async function go(how: "write" | "record") {
    setGoing(how);
    const id = await minutesId();
    setGoing(null);
    if (!id) return;
    if (how === "record") {
      router.push(recordingPath(id, page!.event.id, { record: true }));
    } else {
      router.push({ pathname: "/minutes-details", params: { id } });
    }
  }

  return (
    <ActionBar
      summary={{ title: MINUTES_BAR_WORDS.title, meta: bar.line }}
      options={
        <Button
          label={MINUTES_BAR_WORDS.write}
          pending={going === "write"}
          onPress={() => void go("write")}
        />
      }
      main={{
        label: MINUTES_BAR_WORDS.record,
        pending: going === "record",
        onPress: () => void go("record"),
      }}
    />
  );
}
