import { color, size, space } from "@repo/theme/phone";
import { AlbumTile } from "@repo/ui/phone/album-tile";
import { albumTileStates } from "@repo/ui/states/album-tile";
import { AudienceLine } from "@repo/ui/phone/audience-line";
import { audienceLineStates } from "@repo/ui/states/audience-line";
import { ChoiceMark } from "@repo/ui/phone/choice-mark";
import { AtInset } from "@repo/ui/phone/edge";
import { PhotoSquare } from "@repo/ui/phone/photo-square";
import { photoSquareStates } from "@repo/ui/states/photo-square";
import { StyleSheet, View } from "react-native";
import { Note, Section, Stack } from "./gallery-kit";

const PHOTO = (
  <View style={[StyleSheet.absoluteFill, { backgroundColor: color.held }]} />
);

/** What Photos is made of. */
export function Photos() {
  return (
    <Section title="Photos">
      <AtInset>
        <Stack>
          {Object.entries(albumTileStates).map(
            ([state, { covered, ...album }]) => (
              <View key={state}>
                <View style={album.lead ? styles.lead : styles.upright}>
                  <AlbumTile
                    {...album}
                    cover={covered ? PHOTO : null}
                    entries={[]}
                    onPress={() => {}}
                  />
                </View>
                <Note>{`an album: ${state}`}</Note>
              </View>
            ),
          )}
          {Object.entries(photoSquareStates).map(([state, square]) => (
            <View key={state} style={styles.square}>
              <PhotoSquare {...square} picture={PHOTO} />
              <Note>{`a photo: ${state}`}</Note>
            </View>
          ))}
          {[false, true].map((picked) => (
            <View key={String(picked)} style={styles.square}>
              <PhotoSquare picture={PHOTO}>
                <View style={styles.mark}>
                  <ChoiceMark shape="round" on="photo" checked={picked} />
                </View>
              </PhotoSquare>
              <Note>{picked ? "a photo, picked" : "a photo to pick"}</Note>
            </View>
          ))}
          {Object.entries(audienceLineStates).map(([state, line]) => (
            <View key={state}>
              <AudienceLine {...line} />
              <Note>{`who will see them: ${state}`}</Note>
            </View>
          ))}
        </Stack>
      </AtInset>
    </Section>
  );
}

const styles = StyleSheet.create({
  lead: { flexDirection: "row", height: size.tileWide },
  // Four by five, as an upright cover is.
  upright: {
    flexDirection: "row",
    width: size.tileWide,
    height: size.rowPicker,
  },
  square: { width: size.linkPicture },
  mark: { position: "absolute", top: space[1.5], right: space[1.5] },
});
