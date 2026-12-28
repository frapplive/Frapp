import { useRouter } from "expo-router";
import { NOT_FOUND_WORDS } from "@repo/validation";
import { Header } from "../ui/header";
import { Group } from "@repo/ui/phone/group";
import { Screen } from "../ui/screen";
import { LinkButton } from "@repo/ui/phone/link-button";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { HOME_PATH } from "./places";

/**
 * An address under the new Frapp with no screen (3H, #7693; board
 * P3HPhoneNotFound): a stale link, or a screen that moved. One line and the
 * one way on, to Chat, where the app opens; the back arrow stays. Today's
 * app sends such a link home without a word (`app/+not-found.tsx`); inside
 * the new tree the member is told, and one press takes them there.
 */
export function NotFoundScreen() {
  const router = useRouter();
  return (
    <Screen header={<Header title={NOT_FOUND_WORDS.phoneTitle} />}>
      <Group>
        <EmptyLine
          line={NOT_FOUND_WORDS.phoneLine}
          action={
            <LinkButton
              label={NOT_FOUND_WORDS.phoneGoHome}
              onPress={() => router.dismissTo(HOME_PATH)}
            />
          }
        />
      </Group>
    </Screen>
  );
}
