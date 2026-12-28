import { size } from "@repo/theme/phone";
import { Pressable, StyleSheet, View } from "react-native";
import { Face } from "../face/face.phone";
import { FaceHat } from "../flair/flair.phone";
import { pressTag } from "../press-name/press-name.phone";
import { touchReach } from "../touch/touch.phone";
import type { SenderFaceProps } from "./sender-face.model";

const REACH = touchReach(size.face, { width: size.face });

/**
 * The face beside a message, in a box of its own so the hat sits on the face
 * wherever that stands. A tap opens whose it is; a screen reader does so from
 * the message itself.
 */
export function SenderFace({
  hat = false,
  onOpen,
  onHold,
  ...face
}: SenderFaceProps<string | number> & {
  onOpen?: () => void;
  onHold?: () => void;
}) {
  const drawn = (
    <>
      <Face {...face} />
      {hat ? <FaceHat /> : null}
    </>
  );
  return onOpen ? (
    <Pressable
      {...pressTag("Sender's face")}
      testID="sender-face"
      accessible={false}
      hitSlop={REACH}
      onPress={onOpen}
      onLongPress={onHold}
      style={styles.box}
    >
      {drawn}
    </Pressable>
  ) : (
    <View testID="sender-face" style={styles.box}>
      {drawn}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: size.face, height: size.face },
});
