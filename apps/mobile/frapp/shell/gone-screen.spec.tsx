import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
import { CONTROL_WORDS } from "@repo/validation";
import { screenText } from "@/test/screen-text";

const nav = vi.hoisted(() => ({
  back: vi.fn(),
  replace: vi.fn(),
  behind: true,
}));
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useCurrentChapter: () => ({ data: undefined }),
}));
vi.mock("expo-router", () => ({
  useFocusEffect: () => undefined,
  useRouter: () => ({ ...nav, canGoBack: () => nav.behind }),
}));

import { FrappUi } from "@/frapp/ui/provider";
import { GoneScreen } from "./gone-screen";
import { HOME_PATH } from "./places";

let tree: ReactTestRenderer | null = null;
afterEach(() => act(() => tree?.unmount()));

it.each([
  ["back", true],
  ["to Home when a link opened it with nothing behind", false],
])("says the record is gone under a way %s (#8785)", (_, behind) => {
  nav.behind = behind;
  nav.back.mockReset();
  nav.replace.mockReset();
  act(() => {
    tree = create(
      <FrappUi>
        <GoneScreen line="This task is gone" />
      </FrappUi>,
    );
  });
  expect(screenText(tree!)).toContain("This task is gone");
  const [arrow] = tree!.root.findAll(
    (node) =>
      node.props.accessibilityLabel === CONTROL_WORDS.back &&
      typeof node.props.onPress === "function",
  );
  act(() => arrow!.props.onPress());
  expect(nav.back.mock.calls).toEqual(behind ? [[]] : []);
  expect(nav.replace.mock.calls).toEqual(behind ? [] : [[HOME_PATH]]);
});

it("is what every route draws when its address names nothing", () => {
  const routes = path.resolve(__dirname, "../../app");
  const bare = readdirSync(routes, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".tsx"))
    .filter((file) =>
      readFileSync(path.join(routes, file), "utf8").includes("<EmptyLine"),
    );
  expect(bare).toEqual([]);
});
