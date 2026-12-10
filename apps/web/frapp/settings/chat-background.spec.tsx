import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  background: "plain" as string | undefined,
  pending: false,
  failed: false,
  refetch: vi.fn(),
  mutate: vi.fn(),
  saving: false,
  saveError: null as unknown,
  offline: false,
}));

vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline }),
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useChapterChatBackground: () => ({
      isPending: state.pending,
      isError: state.failed,
      isFetching: false,
      error: new TypeError("Failed to fetch"),
      data: state.pending ? undefined : { background: state.background },
      refetch: state.refetch,
    }),
    useSetChapterChatBackground: () => ({
      mutate: state.mutate,
      isPending: state.saving,
      error: state.saveError,
    }),
    useCurrentChapter: () => ({ data: { name: "Tau Nu" } }),
  };
});

import { ChatBackgroundRow, ChatBackgroundView } from "./chat-background";

describe("Settings › Chapter › Chat › Chat background", () => {
  beforeEach(() => {
    state.background = "plain";
    state.pending = false;
    state.failed = false;
    state.saving = false;
    state.saveError = null;
    state.offline = false;
    state.mutate.mockReset();
    state.refetch.mockReset();
  });

  it("names the chapter's default on its row", async () => {
    state.background = "letters";
    const onOpen = vi.fn();
    render(<ChatBackgroundRow onOpen={onOpen} />);
    expect(screen.getByText("Letters")).toBeInTheDocument();
    await userEvent.click(screen.getByText("Chat background"));
    expect(onOpen).toHaveBeenCalled();
  });

  it("checks the stored paint, each led by its swatch", () => {
    render(<ChatBackgroundView />);
    expect(screen.getByRole("radio", { name: "Plain" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(
      document.querySelector('[data-swatch="letters"]'),
    ).toBeInTheDocument();
  });

  it("saves a built-in the moment it's picked", async () => {
    render(<ChatBackgroundView />);
    await userEvent.click(screen.getByRole("radio", { name: "Letters" }));
    expect(state.mutate).toHaveBeenCalledWith({
      background: "letters",
      photo: undefined,
    });
  });

  it("uploads a photo and saves it as the background", () => {
    render(<ChatBackgroundView />);
    const input = screen.getByLabelText("Upload a photo", {
      selector: "input",
    });
    const file = new File(["x"], "crest.png", { type: "image/png" });
    fireEvent.change(input, { target: { files: [file] } });
    expect(state.mutate).toHaveBeenCalledWith({
      background: "photo",
      photo: { body: file, filename: "crest.png", contentType: "image/png" },
    });
  });

  it("refuses a file that isn't an image, by name", () => {
    render(<ChatBackgroundView />);
    const input = screen.getByLabelText("Upload a photo", {
      selector: "input",
    });
    fireEvent.change(input, {
      target: {
        files: [new File(["x"], "notes.pdf", { type: "application/pdf" })],
      },
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Pick a JPEG, PNG, GIF or WebP image.",
    );
    expect(state.mutate).not.toHaveBeenCalled();
  });

  it("offers Replace photo while the default is a photo", () => {
    state.background = "photo";
    render(<ChatBackgroundView />);
    expect(
      screen.getByRole("button", { name: "Replace photo" }),
    ).toBeInTheDocument();
  });

  it("picks nothing offline", async () => {
    state.offline = true;
    render(<ChatBackgroundView />);
    await userEvent.click(screen.getByRole("radio", { name: "Letters" }));
    expect(state.mutate).not.toHaveBeenCalled();
  });

  it("says a failed read with a retry", async () => {
    state.failed = true;
    render(<ChatBackgroundView />);
    expect(
      screen.getByText("Couldn't load the chat background."),
    ).toBeInTheDocument();
  });
});
