import { beforeEach, describe, expect, it, vi } from "vitest";
import { chatToast } from "./chat-toast";

const errorToast = vi.hoisted(() => vi.fn());
vi.mock("@repo/ui/web/toast", () => ({ errorToast }));

beforeEach(() => errorToast.mockClear());

describe("chatToast", () => {
  it("says what failed, then why, recorded by what failed (#8544)", () => {
    chatToast({ title: "Couldn't react", description: "You're offline." });
    expect(errorToast).toHaveBeenCalledExactlyOnceWith({
      line: "Couldn't react. You're offline.",
      track: "chat: Couldn't react",
    });
  });
});
