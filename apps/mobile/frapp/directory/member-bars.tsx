import { StyleSheet, View } from "react-native";
import { DIRECTORY_WORDS as WORDS } from "@repo/hooks";
import { size } from "@repo/theme/phone";
import { NameCardBars } from "../ui/name-card-bars";
import { Skeleton } from "@repo/ui/phone/skeleton";

/** A member's page while they load. */
export function MemberBars() {
  return (
    <Skeleton label={WORDS.memberLoading}>
      <View style={styles.card}>
        <NameCardBars />
      </View>
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  card: { paddingHorizontal: size.screenInset },
});
