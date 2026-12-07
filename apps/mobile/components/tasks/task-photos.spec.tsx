/** @vitest-environment jsdom */
import React from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { act } from "react";
import * as WebBrowser from "expo-web-browser";
import { describe, expect, it, vi } from "vitest";
import type { LiveTaskPhoto } from "@repo/hooks";
import { InOverlayLayer } from "@/components/overlay-layer";
import { FrappThemeProvider } from "@/lib/theme";
import { screenText } from "@/test/screen-text";

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  // "pending-" photos are still signing; "broken-" ones failed to.
  useTaskPhotoUrl: (_taskId: string, photo: { id: string } | null) => {
    const photoId = photo?.id ?? null;
    return {
      data:
        photoId && !/^(pending|broken)-/.test(photoId)
          ? `https://signed/${photoId}`
          : undefined,
      isError: Boolean(photoId?.startsWith("broken-")),
    };
  },
}));

import { TaskPhotoPicker, TaskProof, type TaskProofView } from "./task-photos";

const photo = (id: string, kind: LiveTaskPhoto["kind"]): LiveTaskPhoto => ({
  id,
  kind,
  storage_path: `chapters/c/tasks/${id}/p.jpg`,
});

const TASK: TaskProofView = {
  id: "t1",
  photos: [],
  proofLink: null,
  sentBackReason: null,
  completionNote: null,
};

function render(node: React.ReactElement): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(<FrappThemeProvider>{node}</FrappThemeProvider>);
  });
  return tree;
}

const byLabel = (tree: ReactTestRenderer, label: string) =>
  tree.root.find(
    (node) =>
      (node.type as unknown) === "Pressable" &&
      node.props.accessibilityLabel === label,
  );

describe("TaskProof (#4635)", () => {
  it("draws nothing for a task with no photos, proof or reason", () => {
    expect(
      render(<TaskProof task={TASK} showProof sentBack={false} />).toJSON(),
    ).toBeNull();
  });

  it("shows reference photos to anyone, and the proof only to its readers", () => {
    const task = {
      ...TASK,
      photos: [photo("r1", "reference"), photo("p1", "proof")],
      proofLink: "https://www.example.com/report",
      completionNote: "Mopped twice",
    };
    const hidden = screenText(
      render(<TaskProof task={task} showProof={false} sentBack={false} />),
    );
    expect(hidden).toContain("Photos");
    expect(hidden).not.toContain("Proof");
    expect(hidden).not.toContain("example.com");
    expect(hidden).not.toContain("Mopped twice");

    const shown = screenText(
      render(<TaskProof task={task} showProof sentBack={false} />),
    );
    expect(shown).toContain("Proof");
    expect(shown).toContain("example.com");
    expect(shown).toContain("Mopped twice");
  });

  it("shows the reason while it Needs changes, not once it's settled with no reply", () => {
    const task = { ...TASK, sentBackReason: "Floor is still sticky" };
    expect(
      screenText(render(<TaskProof task={task} showProof sentBack />)),
    ).toContain("Floor is still sticky");
    expect(
      render(<TaskProof task={task} showProof sentBack={false} />).toJSON(),
    ).toBeNull();
  });

  it("opens a proof link in the browser", async () => {
    const tree = render(
      <TaskProof
        task={{ ...TASK, proofLink: "https://docs.example.com/x" }}
        showProof
        sentBack={false}
      />,
    );
    await act(async () => {
      byLabel(
        tree,
        "Proof link: docs.example.com, opens in the browser",
      ).props.onPress();
    });
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
      "https://docs.example.com/x",
    );
  });

  it("shows a stored link to a name that resolves nowhere as text, with nothing to tap (#5882)", () => {
    vi.mocked(WebBrowser.openBrowserAsync).mockClear();
    const tree = render(
      <TaskProof
        task={{ ...TASK, proofLink: "https://test" }}
        showProof
        sentBack={false}
      />,
    );
    const chips = tree.root.findAll(
      (node) =>
        node.props.accessibilityLabel ===
          "Proof link, not a working web address: https://test" &&
        typeof node.type === "string",
    );
    expect(chips.length).toBeGreaterThan(0);
    expect(chips.every((node) => node.props.onPress === undefined)).toBe(true);
    expect(screenText(tree)).toContain("https://test");
    expect(screenText(tree)).toContain("not a working link");
    expect(
      tree.root.findAll((node) => node.props.accessibilityRole === "link"),
    ).toHaveLength(0);
    expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled();
  });

  it("opens the shared photo pager on the photo tapped, never a Modal (#6330)", () => {
    const tree = render(
      <TaskProof
        task={{
          ...TASK,
          photos: [photo("p1", "proof"), photo("p2", "proof")],
        }}
        showProof
        sentBack={false}
      />,
    );
    expect(tree.root.findAllByType(InOverlayLayer)).toHaveLength(0);
    act(() =>
      byLabel(tree, "Proof, photo 2 of 2, opens full size").props.onPress(),
    );
    const layer = tree.root.findByType(InOverlayLayer);
    expect(screenText(tree)).toContain("2 of 2");
    expect(
      tree.root.findAll((node) => (node.type as unknown) === "Modal"),
    ).toHaveLength(0);
    const list = layer.find((node) => (node.type as unknown) === "FlatList");
    expect(list.props.initialScrollIndex).toBe(1);
    // Each page draws the stored photo, full size, read as what it is.
    const page = (
      list.props.renderItem as (info: {
        item: LiveTaskPhoto;
        index: number;
      }) => React.ReactElement<{
        accessibilityLabel: string;
        children: React.ReactElement<{ photoId: string; contain: boolean }>;
      }>
    )({ item: photo("p2", "proof"), index: 1 });
    expect(page.props.accessibilityLabel).toBe("Proof, photo 2 of 2");
    expect(page.props.children.props).toMatchObject({
      photo: { id: "p2" },
      contain: true,
    });
    act(() => byLabel(tree, "Close photo").props.onPress());
    expect(tree.root.findAllByType(InOverlayLayer)).toHaveLength(0);
  });

  it("never leaves a pager page just black: a spinner while its link signs, a line if it can't", () => {
    const tree = render(
      <TaskProof
        task={{
          ...TASK,
          photos: [photo("pending-1", "proof"), photo("broken-2", "proof")],
        }}
        showProof
        sentBack={false}
      />,
    );
    act(() =>
      byLabel(tree, "Proof, photo 1 of 2, opens full size").props.onPress(),
    );
    const list = tree.root
      .findByType(InOverlayLayer)
      .find((node) => (node.type as unknown) === "FlatList");
    const pageOf = (item: LiveTaskPhoto, index: number) =>
      render(
        (
          list.props.renderItem as (info: {
            item: LiveTaskPhoto;
            index: number;
          }) => React.ReactElement
        )({ item, index }),
      );
    const pending = pageOf(photo("pending-1", "proof"), 0);
    expect(
      pending.root.findAll(
        (node) => (node.type as unknown) === "ActivityIndicator",
      ),
    ).toHaveLength(1);
    expect(screenText(pageOf(photo("broken-2", "proof"), 1))).toContain(
      "Couldn't load this photo.",
    );
  });
});

describe("TaskPhotoPicker", () => {
  it("offers Add photos while there's room, and says six is the most", () => {
    const onAdd = vi.fn();
    const some = render(
      <TaskPhotoPicker picked={[]} onRemovePicked={() => {}} onAdd={onAdd} />,
    );
    act(() => byLabel(some, "Add photos").props.onPress());
    expect(onAdd).toHaveBeenCalled();

    const kept = Array.from({ length: 6 }, (_, i) =>
      photo(`k${i}`, "reference"),
    );
    const full = render(
      <TaskPhotoPicker
        taskId="t1"
        kept={kept}
        picked={[]}
        onRemovePicked={() => {}}
        onAdd={onAdd}
      />,
    );
    expect(screenText(full)).toContain("6 photos is the most.");
  });

  it("removes a kept photo by its id", () => {
    const onRemoveKept = vi.fn();
    const tree = render(
      <TaskPhotoPicker
        taskId="t1"
        kept={[photo("k1", "reference")]}
        picked={[]}
        onRemoveKept={onRemoveKept}
        onRemovePicked={() => {}}
        onAdd={() => {}}
      />,
    );
    act(() => byLabel(tree, "Remove photo 1").props.onPress());
    expect(onRemoveKept).toHaveBeenCalledWith("k1");
  });
});
