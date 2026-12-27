import { useRouter } from "expo-router";
import { Screen } from "../ui/screen";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { HOME_PATH } from "./places";

/**
 * What a route draws when its address doesn't name the record it opens (a
 * broken link): the record's own "gone" line, under the way back every
 * pushed screen has (#8785).
 */
export function GoneScreen({ line }: { line: string }) {
  const router = useRouter();
  return (
    <Screen
      bar={{
        onBack: () =>
          router.canGoBack() ? router.back() : router.replace(HOME_PATH),
      }}
    >
      <EmptyLine line={line} />
    </Screen>
  );
}
