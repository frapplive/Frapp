import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import {
  PLACE_READS,
  folderRead,
  recordRead,
  type PageWithReads,
  type PlaceReadContext,
} from "./place-reads";
import { documentRow, folderRow } from "./resources-fixtures";
import { documentsQuery, documentsSummaryQuery } from "./use-documents";
import type { FrappClient } from "./use-frapp-client";
import { KEPT_WHILE_OPEN, startReads } from "./warm-reads";

function warm(
  place: keyof typeof PLACE_READS,
  context: Partial<PlaceReadContext> = {},
) {
  const GET = vi.fn(async (path: string) => ({ data: [], path }));
  const queryClient = new QueryClient();
  const ctx: PlaceReadContext = {
    client: { GET } as unknown as FrappClient,
    chapterId: "chapter-1",
    permissions: [],
    access: { permissions: [], enabledModules: { documents: true } },
    meetingsOn: true,
    ...context,
  };
  const start = () => startReads(queryClient, PLACE_READS[place](ctx));
  start();
  const cache = queryClient.getQueryCache();
  return {
    start,
    cache,
    client: queryClient,
    paths: () => GET.mock.calls.map(([path]) => path).sort(),
  };
}

describe("PLACE_READS", () => {
  it("starts what Calendar waits on, and no minutes with meetings off", () => {
    expect(warm("calendar").paths()).toEqual([
      "/v1/event-types",
      "/v1/events",
      "/v1/meetings",
      "/v1/members/birthdays",
      "/v1/tasks",
    ]);
    expect(warm("calendar", { meetingsOn: false }).paths()).not.toContain(
      "/v1/meetings",
    );
  });

  it("starts what Tasks waits on, and suggestions for who may decide them", () => {
    const own = ["/v1/open-tasks", "/v1/tasks"];
    expect(warm("tasks").paths()).toEqual(own);
    for (const holds of ["tasks:manage", "events:update"]) {
      const permissions = [holds];
      expect(warm("tasks", { permissions }).paths()).toEqual([
        "/v1/ai/suggestions",
        ...own,
      ]);
      const access = { permissions, enabledModules: null, chatOnly: true };
      expect(warm("tasks", { permissions, access }).paths()).toEqual(own);
    }
  });

  it("starts a council's own events for its Calendar", () => {
    const access = {
      permissions: [],
      enabledModules: null,
      kind: "council" as const,
    };
    expect(warm("councilCalendar", { access }).paths()).toEqual([
      "/v1/council/events",
    ]);
  });

  it("starts what your profile shows, by the parts turned on", () => {
    const access = {
      permissions: [],
      enabledModules: { points: true, hours: false },
    };
    expect(warm("profile", { access }).paths()).toEqual(["/v1/points/me"]);
  });

  it("starts no points or hours for a council, which has neither", () => {
    const access = {
      permissions: [],
      enabledModules: { points: true, hours: true },
      kind: "council" as const,
    };
    expect(warm("profile", { access }).paths()).toEqual([]);
  });

  // A list with the app's own ten minutes is gone when its page is next
  // opened, which is what made each visit start from nothing.
  it("holds every list for as long as the app is open", () => {
    const access = {
      permissions: ["members:invite"],
      enabledModules: null,
    };
    for (const page of Object.keys(PLACE_READS) as PageWithReads[]) {
      const { cache } = warm(page, { access, permissions: ["members:invite"] });
      for (const query of cache.getAll()) {
        expect([query.queryKey, query.gcTime]).toEqual([
          query.queryKey,
          KEPT_WHILE_OPEN,
        ]);
      }
    }
  });

  it("starts no pledge classes for a council's Directory (#9215)", () => {
    const access = {
      permissions: [],
      enabledModules: null,
      kind: "council" as const,
    };
    expect(warm("directory").paths()).toContain("/v1/pledge-classes");
    expect(warm("directory", { access }).paths()).not.toContain(
      "/v1/pledge-classes",
    );
  });

  it("starts who asked to join for a council's Directory, for who invites", () => {
    const access = {
      permissions: [],
      enabledModules: null,
      kind: "council" as const,
    };
    const asks = "/v1/council/join-requests";
    const permissions = ["members:invite"];
    expect(warm("directory", { access, permissions }).paths()).toContain(asks);
    expect(warm("directory", { access }).paths()).not.toContain(asks);
    expect(warm("directory", { permissions }).paths()).not.toContain(asks);
  });

  it("starts a council's officers only once Frapp has approved it", () => {
    const permissions = ["council:chapters_manage"];
    const officers = "/v1/council/officers";
    const chapters = warm("councilChapters", { permissions });
    expect(chapters.paths()).not.toContain(officers);
    const review = (status: string) => {
      chapters.client.setQueryData(["council", "chapter-1"], {
        review: { status },
      });
      chapters.start();
    };
    review("waiting");
    expect(chapters.paths()).not.toContain(officers);
    review("approved");
    expect(chapters.paths()).toContain(officers);
  });

  it("asks for the invited list only for someone who can invite", () => {
    const officer = warm("directory", { permissions: ["members:invite"] });
    expect(officer.paths()).toHaveLength(warm("directory").paths().length + 1);
  });

  it("asks once however often a row is pointed at", async () => {
    const resources = warm("resources");
    resources.start();
    await vi.waitFor(() =>
      expect(resources.paths()).toEqual([
        "/v1/documents/stars",
        "/v1/documents/summary",
      ]),
    );
    resources.start();
    expect(resources.paths()).toHaveLength(2);
  });

  it("asks for no documents where Resources is only Backwork", () => {
    const access = {
      permissions: ["backwork:upload"],
      enabledModules: { documents: false, meetings: false, backwork: true },
    };
    expect(warm("resources", { access }).paths()).toEqual([]);
  });
});

describe("folderRead", () => {
  const ctx = { client: {} as FrappClient, chapterId: "c" };
  const opened = () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(documentsSummaryQuery(ctx.client, "c").queryKey, {
      folders: [
        {
          ...folderRow("House", { id: "f-house" }),
          files: 4,
          changed_at: null,
        },
        { ...folderRow("Rush", { id: "f-rush" }), files: 1, changed_at: null },
      ],
      documents: [documentRow("Budget", { folder: "Rush" })],
      drive_follows: false,
      link_google: false,
    });
    return queryClient;
  };

  it("reads the list the open folder reads, by its id or its name", () => {
    const list = documentsQuery(ctx.client, "c", {
      folder: "House",
      minutes: true,
    }).queryKey;
    for (const id of ["f-house", "House"]) {
      expect(folderRead(opened(), ctx, id)?.queryKey).toEqual(list);
    }
  });

  it("reads nothing for a folder whose files are all here, or that isn't", () => {
    expect(folderRead(opened(), ctx, "Rush")).toBeNull();
    expect(folderRead(opened(), ctx, "gone")).toBeNull();
    expect(folderRead(new QueryClient(), ctx, "House")).toBeNull();
  });
});

describe("recordRead", () => {
  it("reads the one thing the row opens", () => {
    const ctx = { client: {} as FrappClient, chapterId: "c" };
    expect(recordRead(ctx, { kind: "event", id: "e" }).queryKey).toEqual([
      "events",
      "c",
      "e",
    ]);
    expect(recordRead(ctx, { kind: "task", id: "t" }).queryKey).toEqual([
      "tasks",
      "c",
      "detail",
      "t",
    ]);
  });

  it("reads an album's first page as its page keeps it, and no further", async () => {
    const first = { title: "Spring formal", photos: [], next_after: "p90" };
    const GET = vi.fn(async () => ({ data: first }));
    const queryClient = new QueryClient();
    const read = recordRead(
      { client: { GET } as unknown as FrappClient, chapterId: "c" },
      { kind: "album", id: "a" },
    );
    startReads(queryClient, [read]);
    await vi.waitFor(() =>
      expect(queryClient.getQueryData(read.queryKey)).toEqual({
        pages: [first],
        pageParams: [null],
      }),
    );
    expect(GET).toHaveBeenCalledOnce();
  });
});
