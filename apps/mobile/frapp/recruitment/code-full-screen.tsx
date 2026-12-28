import { useKeepAwake } from "expo-keep-awake";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { FormCode } from "@repo/hooks/form-code";
import { CONTROL_WORDS } from "@repo/validation";
import { space } from "@repo/theme/phone";
import { CodeStage } from "@repo/ui/phone/code-stage";
import { ChapterMark } from "@repo/ui/phone/chapter-mark";
import { IconButton } from "@repo/ui/phone/icon-button";
import { Layer } from "@repo/ui/phone/layer";
import { BACK_TOP } from "@repo/ui/phone/way-back";

/** Whose form it is, filling the middle of its code. */
export const markOf = ({ chapter }: FormCode) => (
  <ChapterMark
    size="fill"
    name={chapter.name}
    text={chapter.letters}
    logoUrl={chapter.logoUrl}
  />
);

/** A form's code with the whole phone to itself, which stays awake for it. */
export function CodeFullScreen({
  code,
  onClose,
}: {
  code: FormCode;
  onClose: () => void;
}) {
  return (
    <Layer onBack={onClose}>
      <Stage code={code} onClose={onClose} />
    </Layer>
  );
}

function Stage({ code, onClose }: { code: FormCode; onClose: () => void }) {
  useKeepAwake("form-code", { suppressDeactivateWarnings: true });
  const { top } = useSafeAreaInsets();
  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      <CodeStage
        name={code.chapter.name}
        line={code.line}
        link={code.link}
        code={{ drawing: code.drawing, label: code.label, mark: markOf(code) }}
        close={
          <View style={[styles.close, { top: top + BACK_TOP }]}>
            <IconButton
              symbol="close"
              label={CONTROL_WORDS.close}
              onPress={onClose}
            />
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  close: { position: "absolute", left: space[1] },
});
