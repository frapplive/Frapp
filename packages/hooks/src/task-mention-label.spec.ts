/** @vitest-environment jsdom */
import { createElement, type ReactNode } from "react";
import { renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

vi.mock("./use-frapp-client", () => ({
  useActiveChapterId: () => "chapter-1",
  useFrappClient: () => ({}),
}));

import { taskMentionKeys, useTaskMentionLabelFor } from "./task-mentions";

/**
 * #6509: an edit box shows each task mention in the words its chip draws,
 * read from the chip's own cache under the active chapter, on the phone and
 * in the new web chat (#6450 step 3e).
 */
describe("useTaskMentionLabelFor", () => {
  function labelFor(seed: (client: QueryClient) => void) {
    const client = new QueryClient();
    seed(client);
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client }, children);
    return renderHook(() => useTaskMentionLabelFor(), { wrapper }).result
      .current;
  }

  it("reads the chip's title, and the chip's words for what it can't show", () => {
    const read = labelFor((client) => {
      client.setQueryData(taskMentionKeys.one("chapter-1", "a"), {
        task_id: "a",
        state: "ok",
        title: "Book the venue",
      });
      client.setQueryData(taskMentionKeys.one("chapter-1", "b"), {
        task_id: "b",
        state: "hidden",
        title: null,
      });
    });
    expect(read("a")).toBe("+Book the venue");
    expect(read("b")).toBe("+a task");
    expect(read("not-read")).toBe("+Task");
  });

  it("never reads another chapter's chip", () => {
    const read = labelFor((client) =>
      client.setQueryData(taskMentionKeys.one("chapter-2", "a"), {
        task_id: "a",
        state: "ok",
        title: "Elsewhere",
      }),
    );
    expect(read("a")).toBe("+Task");
  });
});
