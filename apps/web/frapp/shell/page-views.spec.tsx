import {
  act,
  cleanup,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { countsAsUnsaved } from "@repo/chat-core/unsaved-work";

const { router, version, chunks, fetched, stub, settingsCode } = vi.hoisted(
  () => {
    const fetched: string[] = [];
    /** A page that says it was fetched, and draws its name. */
    const stub = (name: string) => () => {
      fetched.push(name);
      return { [name]: () => <h1>{name}</h1> };
    };
    return {
      fetched,
      stub,
      router: { push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() },
      version: { served: "one" as string | null },
      chunks: { photosGone: false, settingsBroken: false },
      settingsCode: {
        page: vi.fn(async () => {}),
        rest: vi.fn(async () => {}),
      },
    };
  },
);

vi.mock("next/navigation", async () => {
  const React = await import("react");
  return {
    useRouter: () => router,
    // Next folds pushState into its router, so the path follows it.
    usePathname: () => {
      const [path, setPath] = React.useState(window.location.pathname);
      React.useEffect(() => {
        const { pushState, replaceState } = window.history;
        const follow = (of: typeof pushState) =>
          function followed(
            this: History,
            ...args: Parameters<History["pushState"]>
          ) {
            of.apply(this, args);
            setPath(window.location.pathname);
          };
        window.history.pushState = follow(pushState);
        window.history.replaceState = follow(replaceState);
        return () => {
          Object.assign(window.history, { pushState, replaceState });
        };
      }, []);
      return path;
    },
  };
});
vi.mock("next/link", () => ({
  default: ({
    href,
    prefetch,
    onNavigate,
    children,
  }: {
    href: string;
    prefetch?: boolean;
    onNavigate: (event: { preventDefault: () => void }) => void;
    children: ReactNode;
  }) => (
    <a
      href={href}
      data-prefetch={String(prefetch)}
      onClick={(event) => {
        event.preventDefault();
        let kept = false;
        onNavigate({ preventDefault: () => (kept = true) });
        if (!kept) router.push(href);
      }}
    >
      {children}
    </a>
  ),
}));
vi.mock("../chat/chat-pages", () => ({
  ChatPage: () => <h1>Chat page</h1>,
  MessagesPage: () => <h1>Messages page</h1>,
}));
vi.mock("../events/events-place", () => ({
  EventsPlace: () => <h1>Calendar page</h1>,
}));
vi.mock("../events/meeting-address", () => ({
  MeetingAddress: ({
    meetingId,
    part,
  }: {
    meetingId: string;
    part: string;
  }) => <h1>{`${meetingId} ${part}`}</h1>,
}));
vi.mock("../directory/directory-page", () => ({
  DirectoryPage: ({ own }: { own?: boolean }) => (
    <h1>{own ? "Your profile" : "Directory page"}</h1>
  ),
}));
vi.mock("../settings/settings-window", () => ({
  SettingsWindow: function Settings() {
    const [opened] = useState(() => window.location.pathname);
    if (chunks.settingsBroken && window.location.pathname.endsWith("/logs")) {
      throw new Error("Logs broke");
    }
    return <h1>{`Settings opened at ${opened}`}</h1>;
  },
}));
vi.mock("../settings/settings-page-views", () => ({
  ALL_SETTINGS_PAGES: [settingsCode.rest],
  settingsPageCode: settingsCode.page,
}));
vi.mock("../photos/photos-page", () => ({
  get PhotosPage() {
    if (chunks.photosGone) {
      throw Object.assign(new Error("Failed to load chunk"), {
        name: "ChunkLoadError",
      });
    }
    return function PhotosPage() {
      return <h1>Photos page</h1>;
    };
  },
}));
vi.mock("../resources/resources-page", stub("ResourcesPage"));
vi.mock(
  "../resources/backwork/backwork-upload-page",
  stub("BackworkUploadPage"),
);
vi.mock("../recruitment/recruitment-page", stub("RecruitmentPage"));
vi.mock("./whats-new-page", stub("WhatsNewPage"));
vi.mock("../suggestions/suggestions-page", stub("SuggestionsPage"));
vi.mock("./setup-page", stub("SetupPage"));
vi.mock("../council/chapters-page", stub("ChaptersPage"));
vi.mock("../council/events-page", stub("CouncilEventsPage"));
vi.mock("../council/recruitment-page", stub("CouncilRecruitmentPage"));
vi.mock("../new-version/version", () => ({
  RUNNING_VERSION: "one",
  servedVersion: async () => version.served,
}));
vi.mock("../root/frapp-error", () => ({
  FrappError: ({ retry }: { retry: () => void }) => (
    <button onClick={retry}>Try again</button>
  ),
}));
vi.mock("./system-pages", () => ({ FrappLoading: () => <p>Loading</p> }));

import { Link, useRouter } from "@repo/ui/web/page-move";
import { noteTriedVersion, takeReloadNote } from "../new-version/reload-note";
import { isOpeningPage } from "./opening";
import {
  PageAtAddress,
  PageMovesProvider,
  pageDrawnAt,
  useKeepPagesReady,
} from "./page-views";
import { routePages } from "./route-pages";

let push: (href: string) => void;
function Router() {
  const { push: go } = useRouter();
  useEffect(() => {
    push = go;
  }, [go]);
  return null;
}

async function open(address: string) {
  window.history.replaceState(null, "", address);
  document.title = "Chat · Frapp";
  await act(async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <PageMovesProvider>
          <Router />
          <Link href="/events?event=e1">An event</Link>
          <Link href="/nowhere">Nowhere</Link>
          <PageAtAddress>
            <h1>What Next drew</h1>
          </PageAtAddress>
        </PageMovesProvider>
      </QueryClientProvider>,
    );
  });
}

const press = (on: HTMLElement) => act(async () => on.click());
const go = (href: string) => act(async () => push(href));
const reload = vi.fn();
const real = window.location;

beforeEach(() => {
  vi.clearAllMocks();
  version.served = "one";
  chunks.photosGone = false;
  chunks.settingsBroken = false;
  window.sessionStorage.clear();
  vi.stubGlobal(
    "location",
    new Proxy(
      {},
      {
        get: (_, name) =>
          name === "reload" ? reload : Reflect.get(real, name),
      },
    ),
  );
});

describe("the pages the shell draws", () => {
  // A page left out is asked of the web server, which loads the whole app
  // again after a deploy (#9423).
  it("holds every page of the app but the ones only the server answers", () => {
    const left = routePages()
      .filter(({ file }) => file.includes("(shell)"))
      .map(({ route }) => route)
      .filter(
        (route) =>
          !pageDrawnAt(
            route
              .replace("/settings/[page]", "/settings/account")
              .replace("/settings/chapter/[page]", "/settings/chapter/roles")
              .replace("[id]", "m1"),
          ),
      );
    // `/billing` only sends its address on, by role.
    expect(left.sort()).toEqual(["/[...missing]", "/billing", "/gallery"]);
  });

  it("goes from page to page by a link and by a button, and asks the server for neither", async () => {
    await open("/chat");
    expect(await screen.findByText("Chat page")).toBeInTheDocument();
    await press(screen.getByText("An event"));
    expect(await screen.findByText("Calendar page")).toBeInTheDocument();
    expect(window.location.href).toContain("/events?event=e1");
    expect(document.title).toBe("Calendar · Frapp");
    await go("/profile");
    expect(await screen.findByText("Your profile")).toBeInTheDocument();
    await go("/meetings/m1/transcript");
    expect(await screen.findByText("m1 transcript")).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.getByText("An event")).toHaveAttribute(
      "data-prefetch",
      "false",
    );
  });

  it("leaves an address it has no page for to Next, and draws what Next did", async () => {
    await open("/chat");
    await press(screen.getByText("Nowhere"));
    expect(router.push).toHaveBeenCalledWith("/nowhere");
    await go("https://example.com/events");
    expect(router.push).toHaveBeenCalledTimes(2);
    await go("/settings/no-such-page");
    expect(router.push).toHaveBeenCalledTimes(3);
  });

  it("opens the page an old link means, from a press or from outside", async () => {
    await open("/chat");
    await go("/settings?tab=roles");
    expect(window.location.pathname).toBe("/settings/chapter/roles");
    expect(router.push).not.toHaveBeenCalled();
    cleanup();
    await open("/settings?tab=billing&checkout=success");
    expect(window.location.href).toContain(
      "/settings/chapter/billing?checkout=success",
    );
    expect(
      await screen.findByText("Settings opened at /settings/chapter/billing"),
    ).toBeInTheDocument();
  });

  it("says so to what closes itself on a press elsewhere (#8669)", async () => {
    await open("/members?member=u1");
    let during = false;
    await act(async () => {
      push("/events");
      during = isOpeningPage();
    });
    expect(during).toBe(true);
  });

  it("draws what Next did at an address it has no page for", async () => {
    await open("/nowhere");
    expect(screen.getByText("What Next drew")).toBeInTheDocument();
  });

  it("keeps a dead address's own title, though it starts like a page's", async () => {
    await open("/events/anything");
    expect(document.title).toBe("Chat · Frapp");
  });

  it("leaves an error behind on the way to another of Settings' pages", async () => {
    chunks.settingsBroken = true;
    await open("/settings/chapter/logs");
    expect(await screen.findByText("Try again")).toBeInTheDocument();
    await go("/settings/account");
    expect(
      await screen.findByText("Settings opened at /settings/account"),
    ).toBeInTheDocument();
  });

  it("asks for the code of the Settings page it goes to, beside the window's", async () => {
    await open("/chat");
    await go("/settings/chapter/roles");
    expect(settingsCode.page).toHaveBeenCalledWith("chapter", "roles");
    expect(settingsCode.rest).not.toHaveBeenCalled();
  });

  it("keeps Settings' window open from one of its pages to the next", async () => {
    await open("/settings/account");
    const window_ = "Settings opened at /settings/account";
    expect(await screen.findByText(window_)).toBeInTheDocument();
    await go("/settings/chapter/roles");
    expect(screen.getByText(window_)).toBeInTheDocument();
    expect(document.title).toBe("Chapter settings · Frapp");
  });
});

describe("a page whose code went with an old version", () => {
  beforeEach(() => {
    chunks.photosGone = true;
  });

  it("loads the app again at the address asked for", async () => {
    version.served = "two";
    await open("/chat");
    await go("/photos");
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(window.location.pathname).toBe("/photos");
    expect(takeReloadNote()).toMatchObject({ how: "code" });
  });

  it("loads the app again once for a version, not round and round", async () => {
    version.served = "two";
    noteTriedVersion("two");
    await open("/chat");
    await go("/photos");
    expect(await screen.findByText("Try again")).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
  });

  it("never loads the app again over unsent words", async () => {
    version.served = "two";
    const done = countsAsUnsaved(() => true);
    await open("/chat");
    await go("/photos");
    expect(await screen.findByText("Try again")).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
    done();
  });

  it("says so instead when nothing newer is out, and Try again asks again", async () => {
    await open("/chat");
    await go("/photos");
    const again = await screen.findByText("Try again");
    expect(reload).not.toHaveBeenCalled();
    chunks.photosGone = false;
    await press(again);
    expect(await screen.findByText("Photos page")).toBeInTheDocument();
  });
});

// Last: every page's code is there from here on.
describe("getting pages ready", () => {
  it("fetches every page's code once the app is idle, so a later deploy can't take one away", async () => {
    vi.stubGlobal("requestIdleCallback", (run: () => void) =>
      window.setTimeout(run),
    );
    renderHook(() => useKeepPagesReady());
    await waitFor(() =>
      expect([...fetched].sort()).toEqual([
        "BackworkUploadPage",
        "ChaptersPage",
        "CouncilEventsPage",
        "CouncilRecruitmentPage",
        "RecruitmentPage",
        "ResourcesPage",
        "SetupPage",
        "SuggestionsPage",
        "WhatsNewPage",
      ]),
    );
    // Settings' own pages come once every place is here.
    await waitFor(() => expect(settingsCode.rest).toHaveBeenCalled());
  });
});
