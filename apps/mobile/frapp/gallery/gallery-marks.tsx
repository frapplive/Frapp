import { ChapterMark } from "@repo/ui/phone/chapter-mark";
import { chapterMarkStates } from "@repo/ui/states/chapter-mark";
import { MarkRow } from "@repo/ui/phone/mark-row";
import { markRowStates } from "@repo/ui/states/mark-row";
import { ChapterTag } from "@repo/ui/phone/chapter-tag";
import { chapterTagStates } from "@repo/ui/states/chapter-tag";
import { ChapterTile, ChapterTiles } from "@repo/ui/phone/chapter-tile";
import { chapterTileStates } from "@repo/ui/states/chapter-tile";
import { SeasonCard } from "@repo/ui/phone/season-card";
import { seasonCardStates } from "@repo/ui/states/season-card";
import { WarnStrip } from "@repo/ui/phone/warn-strip";
import { warnStripStates } from "@repo/ui/states/warn-strip";
import { Button } from "@repo/ui/phone/button";
import { FactBars } from "@repo/ui/phone/fact";
import { FigureBars } from "@repo/ui/phone/figures";
import { SaidCard } from "@repo/ui/phone/said-card";
import { saidCardStates } from "@repo/ui/states/said-card";
import { UpvoteButton, UpvoteTile } from "@repo/ui/phone/upvote";
import { upvoteStates } from "@repo/ui/states/upvote";
import { LiveDot } from "@repo/ui/phone/live-dot";
import { liveDotStates } from "@repo/ui/states/live-dot";
import { DoneMark } from "@repo/ui/phone/done-mark";
import { doneMarkStates } from "@repo/ui/states/done-mark";
import { Face } from "@repo/ui/phone/face";
import { EditBadge } from "@repo/ui/phone/edit-badge";
import { editBadgeStates } from "@repo/ui/states/edit-badge";
import { DriveMark } from "@repo/ui/phone/drive-mark";
import { driveMarkStates } from "@repo/ui/states/drive-mark";
import { KindTile } from "@repo/ui/phone/kind-tile";
import { kindTileStates } from "@repo/ui/states/kind-tile";
import { space } from "@repo/theme/phone";
import { Swatch } from "@repo/ui/phone/swatch";
import { swatchStates } from "@repo/ui/states/swatch";
import { CompareTable } from "@repo/ui/phone/compare-table";
import { compareTableStates } from "@repo/ui/states/compare-table";
import { StyleSheet, View } from "react-native";
import { AtInset } from "@repo/ui/phone/edge";
import { Line, Note, Section, Stack } from "./gallery-kit";

/** Small marks: whose something is, and how it stands. */
export function Marks() {
  return (
    <Section title="Small marks">
      <AtInset>
        <Stack>
          {Object.entries(chapterMarkStates).map(([state, mark]) => (
            <View key={state} style={styles.mark}>
              <ChapterMark {...mark} />
              <Note>{`a chapter’s mark: ${state}`}</Note>
            </View>
          ))}

          {Object.entries(markRowStates).map(([state, row]) => (
            <View key={state} style={styles.mark}>
              <MarkRow {...row} />
              <Note>{`chapters’ marks in a row: ${state}`}</Note>
            </View>
          ))}

          {Object.entries(chapterTagStates).map(([state, { props }]) => (
            <View key={state} style={styles.mark}>
              <Line>
                <ChapterTag {...props} />
              </Line>
              <Note>{`whose chapter someone speaks for: ${state}`}</Note>
            </View>
          ))}

          {Object.entries(seasonCardStates).map(([state, season]) => (
            <View key={state}>
              <SeasonCard {...season} />
              <Note>{`a season: ${state}`}</Note>
            </View>
          ))}

          {Object.entries(warnStripStates).map(
            ([state, { answers, ...strip }]) => (
              <View key={state}>
                <WarnStrip
                  {...strip}
                  action={
                    answers ? (
                      <Button
                        size="small"
                        label={answers}
                        track="gallery: strip"
                        onPress={() => {}}
                      />
                    ) : null
                  }
                />
                <Note>{`a strip on top of a page: ${state}`}</Note>
              </View>
            ),
          )}

          {Object.entries(saidCardStates).map(([state, card]) => (
            <View key={state}>
              <SaidCard {...card} />
              <Note>{`what someone said: ${state}`}</Note>
            </View>
          ))}

          {Object.entries(upvoteStates).map(([state, upvote]) => (
            <View key={state} style={styles.mark}>
              <UpvoteTile {...upvote} />
              <UpvoteButton {...upvote} />
              <Note>{`an upvote: ${state}`}</Note>
            </View>
          ))}

          {Object.entries(liveDotStates).map(([state, props]) => (
            <View key={state} style={styles.mark}>
              <LiveDot {...props} />
              <Note>{`a recording’s dot: ${state}`}</Note>
            </View>
          ))}

          {Object.entries(doneMarkStates).map(([state, props]) => (
            <View key={state} style={styles.mark}>
              <DoneMark {...props} />
              <Note>{`a step: ${state}`}</Note>
            </View>
          ))}

          {Object.entries(editBadgeStates).map(([state, props]) => (
            <View key={state} style={styles.mark}>
              <View>
                <Face name="Maya Chen" size="card" />
                <EditBadge {...props} />
              </View>
              <Note>{`a pencil: ${state}`}</Note>
            </View>
          ))}

          {Object.entries(driveMarkStates).map(([state, props]) => (
            <View key={state} style={styles.mark}>
              <DriveMark {...props} />
              <Note>{`Drive’s mark: ${state}`}</Note>
            </View>
          ))}

          {Object.entries(kindTileStates).map(([state, props]) => (
            <View key={state}>
              <KindTile {...props} />
              <Note>{`a kind on the calendar: ${state}`}</Note>
            </View>
          ))}

          <View style={styles.bars}>
            <FigureBars />
            <FactBars />
            <Note>numbers and facts on their way</Note>
          </View>

          {Object.entries(swatchStates).map(([state, swatch]) => (
            <View key={state} style={styles.swatch}>
              <Swatch {...swatch} />
              <Note>{`a color: ${state}`}</Note>
            </View>
          ))}

          {Object.entries(compareTableStates).map(([state, table]) => (
            <View key={state}>
              <CompareTable {...table} />
              <Note>{`two records side by side: ${state}`}</Note>
            </View>
          ))}
        </Stack>
      </AtInset>
      <ChapterTiles>
        {Object.entries(chapterTileStates).map(([state, tile]) => (
          <ChapterTile
            key={state}
            {...tile}
            onOpen={tile.track ? () => {} : undefined}
          />
        ))}
      </ChapterTiles>
      <Note>chapters as tiles, by how much each has sent</Note>
    </Section>
  );
}

const styles = StyleSheet.create({
  mark: { alignItems: "flex-start" },
  swatch: { flexDirection: "row", alignItems: "center", gap: space[2] },
  bars: { gap: space[2] },
});
