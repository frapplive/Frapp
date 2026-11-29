/** @vitest-environment jsdom */
import React, { act } from "react";
import { Text } from "react-native";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it } from "vitest";
import type { ReleaseNote } from "@repo/validation";
import { FrappThemeProvider } from "@/lib/theme";
import { ReleaseNoteChangeCard } from "./release-note-change-card";
import { ReleaseNoteEntry } from "./release-note-entry";

function renderEntry(note: ReleaseNote, fresh?: string[]): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <FrappThemeProvider>
        <ReleaseNoteEntry note={note} fresh={fresh} />
      </FrappThemeProvider>,
    );
  });
  return tree;
}

function texts(note: ReleaseNote, fresh?: string[]): string[] {
  return renderEntry(note, fresh)
    .root.findAllByType(Text)
    .map((node) => [node.props.children].flat().join(""));
}

describe("ReleaseNoteEntry", () => {
  it("lists a card per change for both first, then Web and Mobile under subheadings", () => {
    expect(
      texts({
        date: "2026-11-12",
        title: "A title",
        changes: ["Both."],
        web: ["Web one.", "Web two."],
        phone: ["Phone."],
      }),
    ).toEqual([
      "November 12, 2026",
      "A title",
      "Frapp",
      "Both.",
      "Web",
      "Frapp",
      "Web one.",
      "Frapp",
      "Web two.",
      "Mobile",
      "Frapp",
      "Phone.",
    ]);
  });

  it("leads each card with the area its line names", () => {
    const tree = renderEntry({
      date: "2026-11-07",
      title: "Old",
      changes: ["Tasks can repeat.", "Chat loads faster."],
    });
    expect(tree.root.findAllByType(ReleaseNoteChangeCard)).toHaveLength(2);
    expect(
      texts({
        date: "2026-11-07",
        title: "Old",
        changes: ["Tasks can repeat.", "Chat loads faster."],
      }),
    ).toEqual([
      "November 7, 2026",
      "Old",
      "Tasks",
      "Tasks can repeat.",
      "Chat",
      "Chat loads faster.",
    ]);
  });

  it("sets apart the cards the latest update brought, under a caption saying so", () => {
    const note: ReleaseNote = {
      date: "2026-11-16",
      title: "A title",
      changes: ["Old.", "New."],
    };
    expect(texts(note, ["New."])).toContain(
      "Lines in bold came with your latest update.",
    );
    const labels = renderEntry(note, ["New."])
      .root.findAllByType(Text)
      .map((node) => node.props.accessibilityLabel as string | undefined);
    expect(labels.filter(Boolean)).toEqual(["New: New."]);
  });

  it("marks nothing when every line of the entry is new", () => {
    expect(
      texts({ date: "2026-11-16", title: "T", changes: ["A."] }, ["A."]),
    ).toEqual(["November 16, 2026", "T", "Frapp", "A."]);
  });
});

describe("ReleaseNoteChangeCard", () => {
  it("names the app after the area when asked and the change is only there", () => {
    const label = (place: "everywhere" | "web" | "phone") => {
      let tree!: ReactTestRenderer;
      act(() => {
        tree = create(
          <FrappThemeProvider>
            <ReleaseNoteChangeCard line="Tasks repeat." place={place} showPlace />
          </FrappThemeProvider>,
        );
      });
      return [tree.root.findAllByType(Text)[0]!.props.children].flat().join("");
    };
    expect(label("everywhere")).toBe("Tasks");
    expect(label("web")).toBe("Tasks · Web");
    expect(label("phone")).toBe("Tasks · Mobile");
  });
});
