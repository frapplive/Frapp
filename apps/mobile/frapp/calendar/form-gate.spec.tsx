import { Text } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  permissions: undefined as string[] | undefined,
  replace: vi.fn(),
}));

vi.mock("expo-router", () => ({
  useRouter: () => ({ replace: state.replace }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMyPermissions: () => ({
    data: state.permissions ? { permissions: state.permissions } : undefined,
  }),
}));

import { FormGate } from "@/frapp/calendar/form-gate";

let tree: ReactTestRenderer | null = null;
afterEach(() => {
  act(() => tree?.unmount());
  tree = null;
  state.replace.mockClear();
});

function gate() {
  act(() => {
    tree = create(
      <FormGate
        allowed={(granted) => granted.includes("events:update")}
        fallback="/x/event?id=e1"
      >
        <Text>Edit form</Text>
      </FormGate>,
    );
  });
  return JSON.stringify(tree!.toJSON());
}

describe("a form's gate (#7008)", () => {
  it("draws nothing while the grants load", () => {
    state.permissions = undefined;
    expect(gate()).toBe("null");
    expect(state.replace).not.toHaveBeenCalled();
  });

  it("opens the form for who may save it", () => {
    state.permissions = ["events:update"];
    expect(gate()).toContain("Edit form");
  });

  it("keeps waiting while the answer waits on another read (who made the event)", () => {
    state.permissions = ["members:view"];
    act(() => {
      tree = create(
        <FormGate allowed={() => undefined} fallback="/x/event?id=e1">
          <Text>Edit form</Text>
        </FormGate>,
      );
    });
    expect(JSON.stringify(tree!.toJSON())).toBe("null");
    expect(state.replace).not.toHaveBeenCalled();
  });

  it("sends anyone else to the page underneath", () => {
    state.permissions = ["members:view"];
    expect(gate()).toBe("null");
    expect(state.replace).toHaveBeenCalledWith("/x/event?id=e1");
  });
});
