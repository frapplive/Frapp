import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { draw, drawnAlike } from "../../testing/parts";
import { conversationSkeletonLook } from "./conversation-skeleton.look";
import { ConversationSkeleton as PhoneSkeleton } from "./conversation-skeleton.phone";
import { conversationSkeletonStates } from "./conversation-skeleton.states";
import { ConversationSkeleton as WebSkeleton } from "./conversation-skeleton.web";

describe.each(Object.entries(conversationSkeletonStates))("%s", (_, state) => {
  it("looks alike on both", () => {
    const { onWeb, onPhone } = drawnAlike(
      conversationSkeletonLook,
      draw(WebSkeleton, state),
      draw(PhoneSkeleton, state),
    );
    // Compact's time stands in web's gutter, and leads the phone's words.
    const byPart = (drawn: readonly (readonly unknown[])[]) =>
      [...drawn].sort(([a], [b]) => String(a).localeCompare(String(b)));
    expect(byPart(onWeb)).toEqual(byPart(onPhone));
  });
});

it("keeps the edge of the pane it is in, on web", () => {
  const area = (state: object) =>
    renderToStaticMarkup(<WebSkeleton {...state} />);
  expect(area({})).toContain("fr:px-pane-pad");
  expect(area({ side: true })).toContain("fr:px-side-pane-pad");
  expect(area({ side: true })).not.toContain("fr:px-pane-pad");
});

it("draws a face for each run, and in Compact its time instead", () => {
  const count = (state: object, part: string) =>
    draw(PhoneSkeleton, state).findAll((node) => node.props.testID === part)
      .length;
  expect(count({}, "skeleton.face")).toBeGreaterThan(0);
  expect(count({}, "conversation-skeleton.time")).toBe(0);
  const compact = { density: "compact" };
  expect(count(compact, "skeleton.face")).toBe(0);
  expect(count(compact, "conversation-skeleton.time")).toBeGreaterThan(0);
});
