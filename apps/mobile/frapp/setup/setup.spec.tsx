import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { useRouter } from "expo-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SetupChecklist, SetupRow as Line } from "@repo/hooks";

/**
 * The officer setup checklist on the phone (#6563): its row atop Chat, and
 * the page a press opens. Who has one, and each line's words and when it's
 * done, are `use-setup-checklist.spec.tsx`'s and the API's.
 */
const h = vi.hoisted(() => ({
  row: null as unknown,
  setup: {} as unknown,
  hide: vi.fn(),
}));

// Its rule and words are `chapters-screen.spec.tsx`'s; a chapter's is empty.
vi.mock("@/frapp/council/council-notice", async () => {
  const { Text } = await import("react-native");
  return { CouncilNotice: () => <Text>{"the council's notice"}</Text> };
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  useSetupRow: () => h.row,
  useSetupRowState: () => "in",
  useSetupChecklist: () => h.setup,
  useHideSetup: () => h.hide,
}));

import { SETUP_CHECKLIST_WORDS as WORDS } from "@repo/validation";
import { SetupRow } from "@/frapp/setup/setup-row";
import { SetupScreen } from "@/frapp/setup/setup-screen";
import {
  DIRECTORY_INVITE_PATH,
  HOME_PATH,
  newEventPath,
  resourceUploadPath,
  SHELL_PATHS,
} from "@/frapp/shell/places";
import { FrappUi } from "@/frapp/ui/provider";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";

const line = (key: Line["key"], done: boolean, meta: string): Line => ({
  key,
  title: WORDS.lines[key],
  meta,
  done,
});
const ROWS = [
  line("members", true, "12 here, 6 invites waiting"),
  line("roles", false, WORDS.onlyYouHaveOne),
  line("event", false, WORDS.noEvent),
  line("document", false, WORDS.noDocument),
];
const list = (rows: Line[]) => {
  const done = rows.filter((row) => row.done).length;
  return {
    rows,
    done,
    total: rows.length,
    progress: WORDS.progress(done, rows.length),
  };
};
const setup = (changes: Partial<SetupChecklist> = {}): SetupChecklist => ({
  offered: true,
  state: "in",
  title: "Set up Northfield",
  list: list(ROWS),
  finished: false,
  failed: false,
  retrying: false,
  retry: vi.fn(),
  ...changes,
});

const router = vi.mocked(useRouter)();
let tree: ReactTestRenderer | undefined;
const draw = async (node: React.ReactElement) => {
  await act(async () => {
    tree = create(<FrappUi>{node}</FrappUi>);
  });
};
const text = () => screenText(tree!);
const { press } = pressByLabel(() => tree!);
const parts = () =>
  tree!.root.findAll(
    (node) =>
      (node.type as unknown) === "View" &&
      node.props.testID === "progress-parts",
  )[0]!.children;

beforeEach(() => {
  vi.clearAllMocks();
  h.row = null;
  h.setup = setup();
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("the setup row atop Chat", () => {
  const open = vi.fn();

  it("says how far along it is, and opens the page", async () => {
    h.row = { title: "Set up Northfield", list: list(ROWS) };
    await draw(<SetupRow onOpenPath={open} />);
    expect(text()).toContain("1 of 4 done");
    await press(/^Set up Northfield/);
    expect(open).toHaveBeenCalledWith(SHELL_PATHS.setup);
  });

  it("isn't there for an officer who has none", async () => {
    await draw(<SetupRow onOpenPath={open} />);
    expect(text()).toBe("");
  });
});

describe("the setup page", () => {
  it("carries the council's notice while Frapp checks it (#8757)", async () => {
    await draw(<SetupScreen />);
    expect(text()).toContain("the council's notice");
  });

  it("draws a part of the bar for each line, and each line's state in words", async () => {
    await draw(<SetupScreen />);
    expect(text()).toContain("Set up Northfield");
    expect(text()).toContain("1 of 4 done");
    expect(parts()).toHaveLength(4);
    await press("Bring them in, done, 12 here, 6 invites waiting");
    expect(router.push).toHaveBeenCalledWith(DIRECTORY_INVITE_PATH);
  });

  it.each([
    [/^Schedule the first event, not done/, newEventPath()],
    [/^Upload the bylaws, not done/, resourceUploadPath(null)],
  ])("opens the screen that does it: %s", async (label, path) => {
    await draw(<SetupScreen />);
    await press(label);
    expect(router.push).toHaveBeenCalledWith(path);
  });

  it("offers a retry when its read fails", async () => {
    const retry = vi.fn();
    h.setup = setup({ list: null, failed: true, retry });
    await draw(<SetupScreen />);
    expect(text()).toContain(WORDS.failed);
    await press(/try again/i);
    expect(retry).toHaveBeenCalled();
  });

  it("goes back to Chat once hidden, or for a chapter it was never for", async () => {
    h.setup = setup({ offered: false, list: null });
    await draw(<SetupScreen />);
    expect(router.dismissTo).toHaveBeenCalledWith(HOME_PATH);
  });

  it("waits, going nowhere, until it knows", async () => {
    h.setup = setup({ offered: null, list: null });
    await draw(<SetupScreen />);
    expect(router.dismissTo).not.toHaveBeenCalled();
  });
});
