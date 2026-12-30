import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

type Drawn = { screen: string; props: Record<string, unknown> };
const route = vi.hoisted(() => {
  const drawn: { screen: string; props: Record<string, unknown> }[] = [];
  return {
    params: {} as Record<string, string | undefined>,
    drawn,
    /** A screen that only says it was drawn, and with what. */
    stands: (screen: string) => (props: Record<string, unknown>) => {
      drawn.push({ screen, props });
      return null;
    },
  };
});

vi.mock("expo-router", () => ({ useLocalSearchParams: () => route.params }));
vi.mock("@/frapp/chat/request-screen", () => ({
  RequestScreen: route.stands("one"),
}));
vi.mock("@/frapp/chat/requests-screen", () => ({
  RequestsScreen: route.stands("list"),
}));
vi.mock("@/frapp/directory/outside-person-screen", () => ({
  OutsidePersonScreen: route.stands("person"),
}));
vi.mock("@/frapp/shell/gone-screen", () => ({
  GoneScreen: route.stands("gone"),
}));

import {
  BETWEEN_WORDS,
  REQUESTS_ALL,
  SHARED_NOT_FOUND_REFUSAL,
} from "@repo/validation";
import MessageRequestRoute from "@/app/(app)/message-request";
import OtherPersonRoute from "@/app/(app)/other-person";
import { otherPersonPath, requestPath } from "../shell/places";

/** The routes of a request between chapters and of its sender's card. */
describe("a request's routes", () => {
  let tree: ReactTestRenderer | undefined;
  /** What `Route` draws at `path`, as its links write it. */
  const at = (Route: React.ComponentType, path: string): Drawn[] => {
    route.params = Object.fromEntries(
      new URL(path, "https://app.test").searchParams,
    );
    route.drawn.length = 0;
    act(() => {
      tree = create(<Route />);
    });
    return [...route.drawn];
  };
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  it("are the list for all of them, and the one that is named", () => {
    expect(at(MessageRequestRoute, requestPath(REQUESTS_ALL))).toEqual([
      { screen: "list", props: {} },
    ]);
    expect(at(MessageRequestRoute, requestPath("q-1"))).toEqual([
      { screen: "one", props: { requestId: "q-1" } },
    ]);
  });

  it("say it isn't there when none is named", () => {
    expect(at(MessageRequestRoute, "/message-request")).toEqual([
      { screen: "gone", props: { line: BETWEEN_WORDS.requestGone } },
    ]);
  });

  it("tell a card which conversation or request it was opened from", () => {
    expect(
      at(
        OtherPersonRoute,
        otherPersonPath("kai", "delta", { openInRequest: "q-1" }),
      ),
    ).toEqual([
      {
        screen: "person",
        props: {
          userId: "kai",
          chapterId: "delta",
          openIn: null,
          openInRequest: "q-1",
        },
      },
    ]);
    expect(
      at(OtherPersonRoute, otherPersonPath("kai", "delta", { openIn: "d-1" })),
    ).toMatchObject([{ props: { openIn: "d-1", openInRequest: null } }]);
    expect(at(OtherPersonRoute, "/other-person")).toEqual([
      { screen: "gone", props: { line: SHARED_NOT_FOUND_REFUSAL } },
    ]);
  });
});
