/** @vitest-environment jsdom */
import React, { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OpenTask } from "@repo/hooks";
import type { TaskWho } from "@repo/validation";

const spies = vi.hoisted(() => ({ presented: 0 }));

vi.mock("@/lib/tasks/use-who-directory", async () => {
  const { buildWhoDirectory: build } =
    await import("@repo/hooks/task-who-picker");
  const directory = build({
    members: [
      { user_id: "u-sam", display_name: "Sam Lee", role_ids: [] },
      { user_id: "u-alex", display_name: "Alex Kim", role_ids: [] },
    ],
    viewerUserId: "u-me",
  });
  return {
    useWhoDirectory: () => ({ directory, people: "ready", sets: "ready" }),
  };
});

// The sheet has its own spec; here a stand-in that records its props and
// that it was presented.
vi.mock("@/components/tasks/who-picker-sheet", async () => {
  const { forwardRef, createElement, useImperativeHandle } =
    await import("react");
  return {
    WhoPickerSheet: forwardRef(function WhoPickerSheet(
      props: object,
      ref: React.Ref<{ present: () => void }>,
    ) {
      useImperativeHandle(ref, () => ({
        present: () => {
          spies.presented += 1;
        },
      }));
      return createElement("WhoPickerSheet", props);
    }),
  };
});

import { OpenTaskWhoPicker } from "./open-task-who-picker";

type SheetProps = {
  value: TaskWho | null;
  onChange: (next: TaskWho | null) => void;
  onDismiss: () => void;
};

const posting = (over: Partial<OpenTask> = {}) =>
  ({
    id: "open-1",
    title: "Drive the van",
    scope: "role",
    scope_id: "role-phil",
    scope_user_ids: null,
    ...over,
  }) as OpenTask;

function mount(item: OpenTask) {
  const onEdit = vi.fn();
  const onClosed = vi.fn();
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <OpenTaskWhoPicker posting={item} onEdit={onEdit} onClosed={onClosed} />,
    );
  });
  const sheet = () =>
    tree.root.findByType("WhoPickerSheet" as unknown as React.ComponentType)
      .props as SheetProps;
  return { sheet, onEdit, onClosed };
}

beforeEach(() => {
  spies.presented = 0;
});

describe("Who can claim, on the phone (#6302)", () => {
  it("opens on the posting's own answer as it mounts", () => {
    const { sheet } = mount(posting());
    expect(spies.presented).toBe(1);
    expect(sheet().value).toEqual({
      kind: "someone",
      target: { kind: "role", id: "role-phil" },
    });
  });

  it("hands the whole pick over once it closes, after onClosed", () => {
    const { sheet, onEdit, onClosed } = mount(posting());
    act(() =>
      sheet().onChange({ kind: "someone", target: { kind: "chapter" } }),
    );
    expect(onEdit).not.toHaveBeenCalled();
    act(() => sheet().onDismiss());
    expect(onClosed).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledWith({ kind: "scope", claimScope: {} });
  });

  it("sends nothing when closed untouched, even on a posting only one person may claim", () => {
    for (const item of [
      posting(),
      posting({ scope: "people", scope_id: null, scope_user_ids: ["u-sam"] }),
    ]) {
      const { sheet, onEdit, onClosed } = mount(item);
      act(() => sheet().onDismiss());
      expect(onClosed).toHaveBeenCalledTimes(1);
      expect(onEdit).not.toHaveBeenCalled();
    }
  });

  it("hands it to one person picked", () => {
    const { sheet, onEdit } = mount(posting());
    act(() => sheet().onChange({ kind: "person", userId: "u-alex" }));
    act(() => sheet().onDismiss());
    expect(onEdit).toHaveBeenCalledWith({ kind: "assign", userId: "u-alex" });
  });
});
