import type { ReactNode } from "react";
import { Pressable, StyleSheet } from "react-native";
import { useMemberDisplayNames } from "@repo/hooks";
import type { EventOver } from "@repo/hooks/event-over";
import type { EventPage } from "@repo/hooks/event-page";
import { RECORDING_SCREEN_WORDS } from "@repo/hooks/meeting-capture";
import { moreLabel } from "@repo/validation";
import { opacity, size, space } from "@repo/theme/phone";
import { OpenedDay } from "@repo/ui/phone/day-ticket";
import { EventTicket } from "@repo/ui/phone/event-ticket";
import { AtInset } from "@repo/ui/phone/edge";
import { Face } from "@repo/ui/phone/face";
import { FaceStack } from "@repo/ui/phone/face-stack";
import { HeaderMenu } from "@repo/ui/phone/header-menu";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { pressTag } from "@repo/ui/phone/press-name";
import { touchReach } from "@repo/ui/phone/touch";

/**
 * The event as its ticket, opened: when, where, who is here or how many
 * came, what it is and what it is about. Once it is over (`eventOver`) it is
 * its day's ticket, whose count opens who came where People is a page of its
 * own (`onPeople`). While a phone records the meeting it says Recording, to
 * everyone who can open it (#8045). `children` is what is set on it.
 */
export function OpenedEvent({
  page: { event, ticket, when, count, countComing, labels, description },
  over,
  more,
  recording,
  onPeople,
  children,
}: {
  page: Extract<EventPage, { status: "ready" }>;
  over: EventOver | null;
  more: readonly MenuEntry[];
  /** A phone is recording the meeting now. */
  recording: boolean;
  onPeople?: () => void;
  children?: ReactNode;
}) {
  const menu =
    more.length > 0 ? (
      <HeaderMenu
        // An opened day's end is dark, where a ticket's is bright.
        surface={over ? "card" : "paper"}
        label={moreLabel(event.name)}
        entries={more}
      />
    ) : null;
  const now = recording ? RECORDING_SCREEN_WORDS.recording : null;
  return (
    <AtInset>
      {over ? (
        <OpenedDay
          {...over}
          name={event.name}
          faces={<CameFaces faces={over.faces} />}
          about={description}
          now={now}
          menu={menu}
          around={{
            count: onPeople
              ? (drawn) => (
                  <Pressable
                    {...pressTag("event-page: who came")}
                    accessibilityRole="button"
                    accessibilityLabel={over.count ?? undefined}
                    hitSlop={REACH}
                    onPress={onPeople}
                    style={({ pressed }) => [
                      styles.count,
                      pressed && styles.pressed,
                    ]}
                  >
                    {drawn}
                  </Pressable>
                )
              : undefined,
          }}
        >
          {children}
        </OpenedDay>
      ) : (
        <EventTicket
          {...ticket}
          name={event.name}
          menu={menu}
          day={when?.day}
          time={when?.time}
          place={event.location?.trim() || null}
          count={countComing ?? count}
          mark={now}
          labels={labels}
          about={description}
        >
          {children}
        </EventTicket>
      )}
    </AtInset>
  );
}

/** The first few who came, before how many. */
function CameFaces({ faces }: Pick<EventOver, "faces">) {
  const { avatarTintFor } = useMemberDisplayNames();
  if (faces.length === 0) return null;
  return (
    <FaceStack>
      {faces.map(({ userId, name, avatarUrl }) => (
        <Face
          key={userId}
          size="small"
          name={name}
          src={avatarUrl}
          tint={avatarTintFor(userId)}
        />
      ))}
    </FaceStack>
  );
}

/** Its faces are shorter than a finger. */
const REACH = touchReach(size.controlSmall);

const styles = StyleSheet.create({
  count: { flexDirection: "row", alignItems: "center", gap: space[2] },
  pressed: { opacity: opacity.pressed },
});
