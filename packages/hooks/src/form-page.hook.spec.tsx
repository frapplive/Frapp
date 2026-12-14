/**
 * `useFormPageRow` (#7590): which copy of a form's row its surface draws,
 * the conversation's live one or the one the card was pressed with.
 */
import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";
import { useFormPageRow } from "./form-page";

const FORM = {
  title: "Formal RSVP",
  questions: [{ id: "q1", type: "short_answer", title: "Name" }],
};

function formRow(overrides: Record<string, unknown> = {}): ChatMessage {
  return {
    id: "m1",
    channel_id: "brothers",
    sender_id: "viewer-1",
    content: "Formal RSVP",
    kind: "form",
    payload: FORM,
    is_deleted: false,
    created_at: "2026-11-29T16:02:00Z",
    ...overrides,
  } as unknown as ChatMessage;
}

const closedRow = () =>
  formRow({ payload: { ...FORM, closed_at: "2026-11-30T00:00:00Z" } });

type Props = { live: ChatMessage | undefined; pressed: ChatMessage };

describe("useFormPageRow", () => {
  it("draws the pressed copy until a live one is seen", () => {
    const pressed = formRow();
    const { result } = renderHook(
      ({ live, pressed: given }: Props) => useFormPageRow(live, given),
      { initialProps: { live: undefined, pressed } as Props },
    );
    expect(result.current.message).toBe(pressed);
    expect(result.current.gone).toBe(false);
  });

  it("stays closed once seen closed, then trimmed from the window", () => {
    const pressed = formRow();
    const closed = closedRow();
    const { result, rerender } = renderHook(
      ({ live, pressed: given }: Props) => useFormPageRow(live, given),
      { initialProps: { live: formRow(), pressed } as Props },
    );
    rerender({ live: closed, pressed });
    expect(result.current.message).toBe(closed);
    rerender({ live: undefined, pressed });
    expect(result.current.message).toBe(closed);
    expect(result.current.gone).toBe(false);
  });

  it("is gone once the live copy is deleted", () => {
    const pressed = formRow();
    const { result, rerender } = renderHook(
      ({ live, pressed: given }: Props) => useFormPageRow(live, given),
      { initialProps: { live: formRow(), pressed } as Props },
    );
    rerender({ live: formRow({ is_deleted: true }), pressed });
    expect(result.current.gone).toBe(true);
    expect(result.current.message).toBeNull();
  });

  it("is gone with no copy at all", () => {
    const { result } = renderHook(() => useFormPageRow(undefined, undefined));
    expect(result.current.gone).toBe(true);
  });
});
