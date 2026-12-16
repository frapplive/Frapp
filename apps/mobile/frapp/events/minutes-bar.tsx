import { type ReactNode, useState } from "react";
import type { GestureResponderEvent } from "react-native";
import { useRouter } from "expo-router";
import { MINUTES_BAR_WORDS, useMinutesBar } from "@repo/hooks/meeting-capture";
import type { EventPage } from "@repo/hooks/event-page";
import { MinutesStartError, useStartMinutes } from "@repo/hooks/start-minutes";
import { errorCopy } from "@repo/hooks/error-copy";
import { minutesPath } from "../shell/places";
import { Menu, useMenu } from "../ui/menu";
import { toast } from "../ui/toast";

type Ready = Extract<EventPage, { status: "ready" }>;

export interface MinutesStart {
  /** "Start minutes", or "Minutes" on the viewer's own draft. */
  label: string;
  /** Who is writing them, when someone is. */
  line: string | null;
  pending: boolean;
  /**
   * Opens Record and Write by hand at the press; where Record isn't
   * offered, goes straight to writing.
   */
  onPress: (event: GestureResponderEvent) => void;
  /** Record is one of its ways. */
  records: boolean;
  /** The menu, drawn beside the button. */
  menu: ReactNode;
  /** The viewer's own minutes on this meeting, once there are any. */
  draftId: string | null;
}

/**
 * One way to start a meeting's minutes while it is on (Paul, 2026-12-15:
 * "one Start that then offers Record or Write by hand"; cutover 3B8, #7282):
 * a press opens the two at the button, as Granola's and Otter's start
 * choices do. `useMinutesBar` (`@repo/hooks/meeting-capture`) says when it
 * shows.
 *
 * Either starts the minutes on this meeting, or opens the draft already on
 * it that this officer may write in. Write by hand opens the one-page editor
 * (3B6, #7288; 3B12, #7290); Record records here, on the meeting's page,
 * and is handed the minutes while they start, so its notice never waits.
 * With no `onRecord` (another phone is recording the meeting) writing is
 * the one way left, so the button does it at the press.
 */
export function useMinutesStart(
  page: Ready | null,
  { onRecord }: { onRecord?: (minutes: Promise<string | null>) => void },
): MinutesStart | null {
  const router = useRouter();
  const bar = useMinutesBar(page);
  const minutes = useStartMinutes();
  const menu = useMenu();
  const [going, setGoing] = useState(false);
  if (!page || !bar) return null;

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
    setGoing(true);
    const minutes = minutesId();
    // Record's notice opens at the press, while the minutes start (#8045).
    if (how === "record") onRecord?.(minutes);
    const id = await minutes;
    setGoing(false);
    if (id && how === "write") router.push(minutesPath(id));
  }

  return {
    label: bar.draftId ? MINUTES_BAR_WORDS.open : MINUTES_BAR_WORDS.start,
    line: bar.line,
    pending: going,
    onPress: onRecord ? menu.openAt : () => void go("write"),
    records: !!onRecord,
    draftId: bar.draftId,
    menu: onRecord ? (
      <Menu
        at={menu.at}
        side="above"
        label={MINUTES_BAR_WORDS.title}
        onClose={menu.close}
        entries={[
          {
            label: MINUTES_BAR_WORDS.record,
            icon: "mic",
            onSelect: () => void go("record"),
          },
          {
            label: MINUTES_BAR_WORDS.writeByHand,
            icon: "edit",
            onSelect: () => void go("write"),
          },
        ]}
      />
    ) : null,
  };
}
