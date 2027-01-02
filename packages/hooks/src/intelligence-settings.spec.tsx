/** @vitest-environment jsdom */
import { onlineManager } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useIntelligenceSettings } from "./intelligence-settings";
import { createHookWrapper } from "./test-utils";

/**
 * Your Frapp Intelligence page's rules, shared by web's page and the phone's
 * screen, whose own specs draw them. The real reads and writes run here,
 * against a stubbed API.
 */
const answered = (data: unknown) => ({
  data,
  error: undefined,
  response: { status: 200, ok: true },
});
const refused = (statusCode: number, code?: string) => ({
  data: undefined,
  error: { statusCode, code },
  response: { status: statusCode, ok: false },
});
const consent = (answer: "yes" | "no" | null) =>
  answered({ sheet: { version: 1, providers: [], data: [] }, answer });

const api = vi.hoisted(() => ({
  consent: vi.fn(),
  chapter: vi.fn(),
  switches: vi.fn(),
  PUT: vi.fn(),
  DELETE: vi.fn(),
}));
const client = {
  GET: (path: string) =>
    ({
      "/v1/ai/consent": api.consent,
      "/v1/chapters/current": api.chapter,
      "/v1/ai/settings": api.switches,
    })[path]!(),
  PUT: api.PUT,
  DELETE: api.DELETE,
};
const ensureConsent = vi.fn<() => Promise<boolean>>();
const toast = vi.fn();
const errorToast = vi.fn(() => 1);

type Viewer = {
  permissions?: string[];
  council?: boolean;
  isOffline?: boolean;
};
const draw = (viewer: Viewer = {}) =>
  renderHook(
    ({ permissions = [], council = false, isOffline = false }: Viewer) =>
      useIntelligenceSettings({
        context: {
          platform: "web",
          newSettings: true,
          aiAvailable: true,
          isModuleEnabled: () => true,
          permissions,
          council,
        },
        isOffline,
        ensureConsent,
        toast,
        errorToast,
      }),
    {
      initialProps: viewer,
      wrapper: createHookWrapper({ client, chapterId: "c1" }),
    },
  );
const drawReady = async (viewer?: Viewer) => {
  const drawn = draw(viewer);
  await waitFor(() => expect(drawn.result.current.status).toBe("ready"));
  return drawn;
};

describe("useIntelligenceSettings", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.consent.mockResolvedValue(consent("yes"));
    api.chapter.mockResolvedValue(
      answered({ name: "Northfield", kind: "chapter" }),
    );
    api.switches.mockResolvedValue(
      answered({
        meeting_notes: true,
        ask: true,
        chat_source: false,
        nudges: true,
      }),
    );
    api.PUT.mockResolvedValue(consent("no"));
  });
  afterEach(() => onlineManager.setOnline(true));

  describe("the switch", () => {
    it("says so once it is on, and nothing when Meet Frapp Intelligence is closed", async () => {
      api.consent.mockResolvedValue(consent("no"));
      const { result } = await drawReady();
      expect(result.current.on).toBe(false);
      ensureConsent.mockResolvedValueOnce(false);
      await act(async () => result.current.flip(true));
      expect(toast).not.toHaveBeenCalled();
      ensureConsent.mockResolvedValueOnce(true);
      await act(async () => result.current.flip(true));
      expect(toast).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ line: "Frapp Intelligence is on" }),
      );
      expect(errorToast).not.toHaveBeenCalled();
    });

    it("says why it couldn't be turned on", async () => {
      api.consent.mockResolvedValue(consent("no"));
      ensureConsent.mockRejectedValue(new TypeError("Failed to fetch"));
      const { result } = await drawReady();
      await act(async () => result.current.flip(true));
      expect(toast).not.toHaveBeenCalled();
      expect(errorToast).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          line: expect.stringMatching(
            /^Couldn't turn on Frapp Intelligence\. /,
          ),
        }),
      );
    });

    it("turns off at once, sent and said once however fast it is pressed", async () => {
      const { result } = await drawReady();
      await act(async () => {
        result.current.flip(false);
        result.current.flip(false);
      });
      expect(api.PUT).toHaveBeenCalledExactlyOnceWith("/v1/ai/consent", {
        body: { sheet_version: 1, answer: "no" },
      });
      expect(toast).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ line: "Frapp Intelligence is off" }),
      );
      expect(result.current.on).toBe(false);
    });

    it("says why it couldn't be turned off, and stays on", async () => {
      api.PUT.mockResolvedValue(refused(500));
      const { result } = await drawReady();
      await act(async () => result.current.flip(false));
      expect(errorToast).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          line: "Couldn't turn off Frapp Intelligence.",
        }),
      );
      expect(result.current.on).toBe(true);
    });

    it("waits while it is saving, and while there is no connection", async () => {
      let answer!: (value: unknown) => void;
      api.PUT.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      const { result, rerender } = await drawReady();
      expect(result.current.held).toBe(false);
      act(() => result.current.flip(false));
      expect(result.current.held).toBe(true);
      await act(async () => answer(consent("no")));
      expect(result.current.held).toBe(false);
      rerender({ isOffline: true });
      expect(result.current.held).toBe(true);
    });
  });

  describe("with nothing read", () => {
    it("is unavailable where the server has no AI", async () => {
      api.consent.mockResolvedValue(refused(404, "ai.not_available"));
      const { result } = draw();
      expect(result.current.status).toBe("loading");
      await waitFor(() => expect(result.current.status).toBe("unavailable"));
      expect(result.current.failed).toBeNull();
    });

    it("keeps its error card while it is tried again", async () => {
      api.consent.mockResolvedValueOnce(refused(500));
      const { result } = draw();
      await waitFor(() => expect(result.current.status).toBe("error"));
      let answer!: (value: unknown) => void;
      api.consent.mockReturnValueOnce(
        new Promise((resolve) => (answer = resolve)),
      );
      act(() => result.current.failed!.retry());
      await waitFor(() => expect(result.current.failed?.retrying).toBe(true));
      expect(result.current.status).toBe("error");
      await act(async () => answer(consent("yes")));
      await waitFor(() => expect(result.current.status).toBe("ready"));
      expect(result.current.failed).toBeNull();
    });

    it("is offline, with no card, for a read that waits for the connection", async () => {
      onlineManager.setOnline(false);
      const { result } = draw({ isOffline: true });
      expect(result.current).toMatchObject({ status: "offline", failed: null });
      act(() => onlineManager.setOnline(true));
      await waitFor(() => expect(result.current.status).toBe("ready"));
    });

    it("is offline for a read that failed while the connection was down, and read again once it is back", async () => {
      api.consent.mockRejectedValue(new TypeError("Failed to fetch"));
      const { result, rerender } = draw({ isOffline: true });
      await waitFor(() => expect(result.current.status).toBe("offline"));
      expect(result.current.failed).toBeNull();
      expect(api.consent).toHaveBeenCalledTimes(1);
      let answer!: (value: unknown) => void;
      api.consent.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      rerender({ isOffline: false });
      expect(api.consent).toHaveBeenCalledTimes(2);
      await act(async () => answer(consent("yes")));
      await waitFor(() => expect(result.current.status).toBe("ready"));
    });
  });

  describe("the chapter's row", () => {
    it.each([["*"], ["chapter-config:view"]])(
      "is there at once for %s, and then says how many are on",
      async (permission) => {
        let answer!: (value: unknown) => void;
        const settings = await api.switches();
        api.switches.mockClear();
        api.switches.mockReturnValue(
          new Promise((resolve) => (answer = resolve)),
        );
        const { result } = await drawReady({ permissions: [permission] });
        await waitFor(() => expect(api.switches).toHaveBeenCalled());
        expect(result.current.chapter).toEqual({
          name: "Northfield",
          value: null,
        });
        await act(async () => answer(settings));
        await waitFor(() =>
          expect(result.current.chapter?.value).toBe("3 of 4"),
        );
      },
    );

    it("stays when how many are on can't be read, with a dash", async () => {
      api.switches.mockResolvedValue(refused(500));
      const { result } = await drawReady({ permissions: ["*"] });
      await waitFor(() => expect(result.current.chapter?.value).toBe("—"));
    });

    it("is never in a council, whose routes refuse the switches", async () => {
      api.chapter.mockResolvedValue(
        answered({ name: "Northfield Council", kind: "council" }),
      );
      const { result } = await drawReady({ permissions: ["*"], council: true });
      expect(result.current.chapter).toBeNull();
      expect(api.switches).not.toHaveBeenCalled();
    });

    it("is not there for a member, whose page never asks", async () => {
      const { result } = await drawReady({ permissions: ["members:view"] });
      expect(result.current.chapter).toBeNull();
      expect(api.switches).not.toHaveBeenCalled();
    });
  });

  describe("Delete your threads", () => {
    it("is asked first, naming the chapter, and can be called off", async () => {
      const { result } = await drawReady();
      await waitFor(() =>
        expect(result.current.remove.line).toContain("in Northfield"),
      );
      act(() => result.current.remove.ask());
      expect(result.current.remove.asking).toBe(true);
      act(() => result.current.remove.close());
      expect(result.current.remove.asking).toBe(false);
      expect(api.DELETE).not.toHaveBeenCalled();
    });

    it("is sent once however fast it is pressed, and the question waits for its answer", async () => {
      let answer!: (value: unknown) => void;
      api.DELETE.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      const { result } = await drawReady();
      act(() => result.current.remove.ask());
      act(() => {
        result.current.remove.confirm();
        result.current.remove.confirm();
      });
      expect(result.current.remove).toMatchObject({
        asking: true,
        pending: true,
      });
      await act(async () => answer(answered({ deleted: 3 })));
      expect(api.DELETE).toHaveBeenCalledTimes(1);
      expect(result.current.remove).toMatchObject({
        asking: false,
        pending: false,
      });
      expect(toast).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ line: "Deleted 3 threads" }),
      );
    });

    it("waits for the connection, in its question", async () => {
      const { result, rerender } = await drawReady();
      expect(result.current.remove.unmet).toBeNull();
      rerender({ isOffline: true });
      expect(result.current.remove.unmet).toBe("Offline");
      rerender({ isOffline: false });
      // Lost while it is on its way: it is being deleted, not waiting.
      api.DELETE.mockReturnValue(new Promise(() => undefined));
      act(() => result.current.remove.confirm());
      rerender({ isOffline: true });
      expect(result.current.remove).toMatchObject({
        pending: true,
        unmet: null,
      });
    });

    it("says why it failed", async () => {
      api.DELETE.mockResolvedValue(refused(500));
      const { result } = await drawReady();
      act(() => result.current.remove.ask());
      await act(async () => result.current.remove.confirm());
      expect(result.current.remove.asking).toBe(false);
      expect(toast).not.toHaveBeenCalled();
      expect(errorToast).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          line: "Couldn't delete your threads.",
        }),
      );
    });

    it("is still said once the page has been left", async () => {
      let answer!: (value: unknown) => void;
      api.DELETE.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      const { result, unmount } = await drawReady();
      act(() => result.current.remove.confirm());
      unmount();
      await act(async () => answer(answered({ deleted: 1 })));
      expect(toast).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ line: "Deleted 1 thread" }),
      );
    });
  });
});
