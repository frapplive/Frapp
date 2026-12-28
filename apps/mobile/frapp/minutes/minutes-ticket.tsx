import type { ReactNode } from "react";
import { useMinutesTicket } from "@repo/hooks/minutes-ticket";
import type { MeetingMinutes } from "@repo/hooks/use-meetings";
import { paper } from "@repo/theme/paper";
import { OpenedDay } from "@repo/ui/phone/day-ticket";
import { AtInset } from "@repo/ui/phone/edge";
import { Symbol } from "@repo/ui/phone/symbol";
import { TICKET_NAME_AWAY, useTopName } from "@repo/ui/phone/way-back";

/**
 * Minutes on a page of their own, under their meeting's ticket: its day on
 * the stub, or a calendar for minutes with no meeting yet. `children` is what
 * is set on it: its readers, or Link a meeting. Web's `MinutesTicket`
 * (`apps/web/frapp/minutes/minutes-ticket.tsx`).
 */
export function MinutesTicket({
  meeting,
  children,
}: {
  meeting: MeetingMinutes;
  children?: ReactNode;
}) {
  const { color, name, day, when } = useMinutesTicket(meeting);
  useTopName(name, TICKET_NAME_AWAY);
  return (
    <AtInset>
      <OpenedDay
        color={color}
        day={
          day ?? {
            mark: <Symbol name="calendar" size="large" tint={paper.ink} />,
          }
        }
        name={name}
        when={when}
      >
        {children}
      </OpenedDay>
    </AtInset>
  );
}
