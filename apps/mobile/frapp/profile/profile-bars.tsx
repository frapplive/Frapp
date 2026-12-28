import { StyleSheet, View } from "react-native";
import { OWN_PROFILE_WORDS } from "@repo/hooks/own-profile";
import { size, space } from "@repo/theme/phone";
import { FigureBars } from "@repo/ui/phone/figures";
import { Skeleton, SkeletonNameCard } from "@repo/ui/phone/skeleton";

/** Your card and your numbers while your profile loads. */
export function ProfileBars() {
  return (
    <Skeleton label={OWN_PROFILE_WORDS.loading}>
      <View style={styles.top}>
        <SkeletonNameCard />
        <FigureBars />
      </View>
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  top: { gap: space[4], paddingHorizontal: size.screenInset },
});
