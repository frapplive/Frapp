import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { KeptShellContextProvider, keptShellFrom } from "./kept-shell";
import { resolveTenantKind, tenantRowBody, useIsCouncil } from "./tenant-kind";
import type { ChapterMembershipSummary } from "./use-chapters";
import { createHookWrapper } from "./test-utils";
import { useAiChapterSettings } from "./use-ai";
import { useEventTypes } from "./use-event-types";
import { useHouse } from "./use-house";
import { usePledgeClasses } from "./use-pledge-classes";
import { useSemesters } from "./use-semesters";

describe("resolveTenantKind", () => {
  it("reads the open tenant's own answer", () => {
    expect(resolveTenantKind({ current: { kind: "council" } })).toBe("council");
    expect(resolveTenantKind({ current: { kind: "chapter" } })).toBe("chapter");
  });

  it("waits while the read is out", () => {
    expect(resolveTenantKind({ current: undefined })).toBeNull();
    expect(resolveTenantKind({})).toBeNull();
  });

  it("reads an answer from before councils as a chapter", () => {
    expect(resolveTenantKind({ current: {} })).toBe("chapter");
    expect(resolveTenantKind({ current: { kind: null } })).toBe("chapter");
  });

  it("fails open to a chapter when the read failed with nothing cached", () => {
    expect(resolveTenantKind({ currentFailed: true })).toBe("chapter");
  });
});

/** Every read here is refused to a council with `chapter.context.invalid`. */
const CHAPTER_ONLY = [
  "/v1/ai/settings",
  "/v1/event-types",
  "/v1/house",
  "/v1/pledge-classes",
  "/v1/semesters",
];

function open(space: () => Promise<unknown>, keptKind?: "chapter" | "council") {
  const GET = vi.fn((path: string) =>
    path === "/v1/chapters/current"
      ? space()
      : Promise.resolve({ data: [], response: { ok: true, status: 200 } }),
  );
  const Client = createHookWrapper({
    client: { GET },
    chapterId: "space-1",
    userId: "u1",
  });
  const kept = keptKind
    ? keptShellFrom(
        (part) =>
          part === "chapter" ? { name: "Space", kind: keptKind } : undefined,
        null,
      )
    : null;
  const { result } = renderHook(
    () => {
      useSemesters();
      usePledgeClasses();
      useEventTypes();
      useAiChapterSettings();
      useHouse();
      return useIsCouncil();
    },
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <Client>
          <KeptShellContextProvider value={kept}>
            {children}
          </KeptShellContextProvider>
        </Client>
      ),
    },
  );
  const asked = () =>
    GET.mock.calls
      .map(([path]) => path)
      .filter((path) => path !== "/v1/chapters/current")
      .sort();
  return { asked, result };
}

const answer = (kind: string) => () =>
  Promise.resolve({
    data: { id: "space-1", kind },
    response: { ok: true, status: 200 },
  });
const failed = () =>
  Promise.resolve({
    error: { statusCode: 500 },
    response: { ok: false, status: 500 },
  });
const never = () => new Promise<unknown>(() => {});

describe("the reads only a chapter has (#9215)", () => {
  it("go out in a chapter", async () => {
    const { asked } = open(answer("chapter"));
    await waitFor(() => expect(asked()).toEqual(CHAPTER_ONLY));
  });

  it("never go out in a council", async () => {
    const { asked, result } = open(answer("council"));
    await waitFor(() => expect(result.current).toBe(true));
    await act(async () => {});
    expect(asked()).toEqual([]);
  });

  it("wait while the space isn't known", async () => {
    const { asked } = open(never);
    await act(async () => {});
    expect(asked()).toEqual([]);
  });

  it("go by the copy this device kept while the live read is out", async () => {
    const chapter = open(never, "chapter");
    await waitFor(() => expect(chapter.asked()).toEqual(CHAPTER_ONLY));
    const council = open(never, "council");
    await act(async () => {});
    expect(council.asked()).toEqual([]);
    expect(council.result.current).toBe(true);
  });

  it("stay in for a council this device knows, when its read fails", async () => {
    const { asked, result } = open(failed, "council");
    await act(async () => {});
    expect(result.current).toBe(true);
    expect(asked()).toEqual([]);
  });

  it("go out when the space's own read fails", async () => {
    const { asked } = open(failed);
    await waitFor(() => expect(asked()).toEqual(CHAPTER_ONLY));
  });
});

function membership(
  overrides: Omit<Partial<ChapterMembershipSummary>, "chapter"> & {
    chapter?: Partial<ChapterMembershipSummary["chapter"]>;
  },
): ChapterMembershipSummary {
  return {
    chapter_id: "t",
    member_id: "m",
    role_ids: [],
    has_completed_onboarding: true,
    ...overrides,
    chapter: {
      id: "t",
      name: "Tenant",
      university: "Rensselaer Polytechnic Institute",
      subscription_status: "active",
      past_due_since: null,
      accent_color: null,
      logo_path: null,
      donation_url: null,
      created_at: "",
      updated_at: "",
      ...overrides.chapter,
    },
  } as ChapterMembershipSummary;
}

describe("tenantRowBody", () => {
  it("is a chapter's school", () => {
    expect(tenantRowBody(membership({ kind: "chapter" }))).toBe(
      "Rensselaer Polytechnic Institute",
    );
  });

  it("names a council's type before its school", () => {
    expect(
      tenantRowBody(
        membership({ kind: "council", chapter: { council_type: "ifc" } }),
      ),
    ).toBe("Interfraternity Council · Rensselaer Polytechnic Institute");
  });

  it("leaves the type out where the council's name already says it", () => {
    expect(
      tenantRowBody(
        membership({
          kind: "council",
          chapter: {
            name: "RPI Interfraternity Council",
            council_type: "ifc",
          } as never,
        }),
      ),
    ).toBe("Rensselaer Polytechnic Institute");
  });

  it("falls back to the school for a type it doesn't know", () => {
    expect(
      tenantRowBody(
        membership({
          kind: "council",
          // A type from a newer API than this build knows.
          chapter: { council_type: "pta" as never },
        }),
      ),
    ).toBe("Rensselaer Polytechnic Institute");
  });
});
