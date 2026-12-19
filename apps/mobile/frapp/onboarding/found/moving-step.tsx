import { StyleSheet, Text, View } from "react-native";
import { houseInputFrom, type House as HouseRead } from "@repo/hooks";
import { foundingArrival } from "@repo/hooks/founding";
import { FOUND_WORDS, JOIN_WORDS } from "@repo/validation";
import { color, radius, size, space, text } from "../../theme";
import { Button } from "../../ui/button";
import { Face } from "../../ui/face";
import { House } from "../house";
import { JoinFrame, JoinHeading } from "../join/join-frame";

/**
 * They are moving in, on the phone (`mf4`): the live house, each brother
 * who taps the link lighting his room with a ring (`newFaces`, against when
 * the share screen opened), the count climbing, and the one line naming who
 * just moved in. The house is kept fresh by `useHouseLive`, which the flow
 * runs while this screen is up. Open <chapter> goes into the app; Share
 * again brings the sheet back.
 */
export function MovingStep({
  name,
  school,
  logoUrl,
  mark,
  house,
  openedAt,
  onOpenChapter,
  onShareAgain,
}: {
  name: string;
  school: string;
  logoUrl: string | null;
  /**
   * The gable's chapter, as `chapters.name` will name it
   * (`foundingMarkChapter`); `name` is the headings' own.
   */
  mark: { name: string; branding: Record<string, unknown> };
  house: HouseRead | undefined;
  /** When the share screen opened: who joined since is new. */
  openedAt: string | null;
  onOpenChapter: () => void;
  onShareAgain: () => void;
}) {
  const arrival = house ? foundingArrival(house, openedAt) : null;
  const someone = arrival?.newest ?? null;
  const newestArrived =
    someone !== null && arrival!.arrivedIds.includes(someone.memberId);
  const resident = newestArrived
    ? house?.members.find((member) => member.id === someone.memberId)
    : undefined;
  return (
    <JoinFrame
      label={FOUND_WORDS.movingTitle}
      heading={
        <JoinHeading
          eyebrow={JOIN_WORDS.eyebrow(name, school)}
          title={FOUND_WORDS.movingTitle}
          line={
            arrival && arrival.home > 1
              ? FOUND_WORDS.movingLine(arrival.home)
              : FOUND_WORDS.waitingLine
          }
        />
      }
      house={(width, height) => (
        <House
          input={house ? houseInputFrom(house, { seenAt: openedAt }) : null}
          state={
            !house
              ? "blueprint"
              : arrival && arrival.arrivedIds.length > 0
                ? "newFaces"
                : "lit"
          }
          width={width}
          height={height}
          chapter={{ ...mark, logoUrl }}
        />
      )}
      body={
        newestArrived && someone ? (
          <View
            style={styles.arrival}
            accessibilityLiveRegion="polite"
            accessible
          >
            <Face name={someone.name} src={resident?.avatar_url ?? null} />
            <View style={styles.arrivalWords}>
              <Text style={styles.arrivalTitle} numberOfLines={1}>
                {FOUND_WORDS.movedIn(someone.name)}
              </Text>
              <Text style={styles.arrivalLine} numberOfLines={1}>
                {FOUND_WORDS.movedInClass(someone.className)}
              </Text>
            </View>
          </View>
        ) : null
      }
      panel={
        <>
          <Button
            track="moving-step: open chapter"
            wide
            variant="main"
            label={FOUND_WORDS.openChapter(name)}
            onPress={onOpenChapter}
          />
          <Button
            wide
            variant="quiet"
            label={FOUND_WORDS.shareAgain}
            onPress={onShareAgain}
          />
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  arrival: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    padding: size.panePad,
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.pane,
  },
  arrivalWords: { flex: 1, gap: space[0.5] },
  arrivalTitle: { ...text("body", "semibold"), color: color.text },
  arrivalLine: { ...text("meta"), color: color.textMuted },
});
