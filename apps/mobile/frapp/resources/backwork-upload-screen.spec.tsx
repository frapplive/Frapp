import { act, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { router } from "expo-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BackworkCalls } from "@repo/hooks/backwork-batch";

const state = vi.hoisted(() => ({
  permissions: ["backwork:upload"] as string[],
  hold: null as string | null,
  session: null as unknown,
  /** What the next pick gives. */
  picked: {} as unknown,
  yes: vi.fn(),
  ask: vi.fn(async () => true),
  setOnScreen: vi.fn(),
}));

vi.mock("@repo/ui/phone/toast", () => ({
  errorToast: vi.fn(),
  toast: vi.fn(),
  tellNoticeAs: () => vi.fn(),
  useFailureToast: vi.fn(),
}));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => ({ userId: "user-1", chapterId: "chapter-1" }),
}));
vi.mock("@/lib/backwork/session", () => ({
  backworkSession: () => state.session,
}));
vi.mock("@/lib/ask", () => ({ ask: state.ask }));
vi.mock("@/lib/backwork/pick", () => ({
  pickBackworkFiles: async () => state.picked,
  pickBackworkPhotos: async () => state.picked,
}));
vi.mock("@/lib/more/document-upload", () => ({ canPickFiles: () => true }));
vi.mock("@/frapp/ask/meet-sheet", () => ({
  useMeetGate: () => ({ ensureConsent: state.yes, consentSheet: null }),
}));
vi.mock("@/frapp/shell/use-shell-access", () => ({
  useShellAccess: () => ({
    access: { permissions: state.permissions, enabledModules: null },
  }),
}));
vi.mock("@/frapp/chat/chapter-modules", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePaidWriteHold: () => ({ hold: state.hold }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChapterAccent: () => null,
}));

import { FrappClientProvider, type BackworkDraft } from "@repo/hooks";
import { BackworkBatch } from "@repo/hooks/backwork-batch";
import { errorToast, toast } from "@repo/ui/phone/toast";
import type { PhoneDevice, PhoneFile } from "@/lib/backwork/device";
import { BackworkUploadFileScreen } from "@/frapp/resources/backwork-upload-file-screen";
import { BackworkUploadScreen } from "@/frapp/resources/backwork-upload-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { Screen } from "@/frapp/ui/screen";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";

const PDF = "application/pdf";
const PAGE = { width: 600, height: 800 };
const NAME = { x: 10, y: 20, width: 100, height: 12 };
const EXAM = {
  department_code: "CHEM",
  course_number: "1010",
  assignment_type: "Exam",
  document_variant: "Blank Copy",
  semester: "Fall",
  year: 2026,
} as const;

const draft = (
  id: string,
  fields: BackworkDraft["draft_fields"] = EXAM,
): BackworkDraft => ({
  id,
  storage_path: `chapters/c/backwork/${id}/${id}.pdf`,
  is_redacted: false,
  created_at: "2027-01-01T00:00:00Z",
  draft_fields: { title: id, ...fields },
});
const file = (name: string, contentType = PDF): PhoneFile => ({
  name,
  path: name,
  size: 1,
  contentType,
  key: name,
  from: { uri: `file:///${name}` },
});

const never = () => new Promise<never>(() => undefined);
/** The real list, over a phone that reads and sends nothing until told to. */
function newSession() {
  const device = {
    read: vi.fn(never),
    picture: never,
    cover: never,
    original: never,
    put: never,
    stored: ({
      id,
      name,
      contentType,
    }: {
      id: string;
      name: string;
      contentType: string;
    }) => ({ ...file(name, contentType), key: id }),
    forget: vi.fn(),
    pages: vi.fn(async () => [PAGE, PAGE]),
    page: vi.fn(async () => "data:image/jpeg;base64,"),
    text: vi.fn(async () => "Chapter one"),
  } as unknown as PhoneDevice;
  const calls = {
    sort: never,
    findNames: never,
    links: never,
    edit: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
    check: vi.fn(async () => undefined),
  };
  const batch = new BackworkBatch<PhoneFile>({
    device,
    calls: () => calls as unknown as BackworkCalls,
    guard: () => undefined,
    onChangeLost: vi.fn(),
    onSaved: vi.fn(),
  });
  return { batch, device, calls, setOnScreen: state.setOnScreen };
}

let session: ReturnType<typeof newSession>;
let drafts: BackworkDraft[];
const publish = vi.fn();
let tree: ReactTestRenderer | undefined;
const { find, press, longPress } = pressByLabel(() => tree!);

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  state.permissions = ["backwork:upload"];
  state.hold = null;
  state.picked = { files: [], turnedAway: [] };
  state.session = session = newSession();
  drafts = [];
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  session.batch.stop();
});

const settle = () =>
  act(async () => {
    await new Promise((done) => setTimeout(done, 20));
  });
const draw = async (screen: ReactNode) => {
  const ok = { response: new Response(null, { status: 200 }) };
  const client = {
    GET: async (path: string) => ({
      ...ok,
      data: path === "/v1/backwork/drafts" ? drafts : [],
    }),
    POST: async (_: string, { body }: { body: { ids: string[] } }) => ({
      ...ok,
      data: publish(body.ids),
    }),
  };
  await act(async () => {
    tree = create(
      <FrappClientProvider
        client={client as never}
        chapterId="chapter-1"
        userId="user-1"
      >
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <FrappUi>{screen}</FrappUi>
        </QueryClientProvider>
      </FrappClientProvider>,
    );
  });
  await settle();
};
const list = () => draw(<BackworkUploadScreen course={null} />);
const open = (id: string) => draw(<BackworkUploadFileScreen id={id} />);
/** Its pages are drawn a moment after it opens. */
const drawn = () =>
  act(() => vi.waitFor(() => expect(find("Uncover")).not.toHaveLength(0)));
const bar = () => tree!.root.findByType(Screen).props.bar;
const text = () => screenText(tree!);
/** The list held under this name. */
const pickerFor = (label: string) =>
  tree!.root.findAll(
    (node) => node.props.label === label && Array.isArray(node.props.options),
  );

describe("Add to Backwork on the phone", () => {
  it("starts with one thing to do, and takes many files at once", async () => {
    await list();
    expect(text()).toContain("No files added");
    expect(bar().main.label).toBe("Add files");
    expect(bar().options).toMatchObject([{ label: "Add photos" }]);
    state.picked = {
      files: [file("a.pdf"), file("b.pdf")],
      turnedAway: [{ name: "setup.exe", reason: "This kind can't be added" }],
    };
    await act(async () => bar().main.onPress());
    expect(session.batch.getState().items).toHaveLength(2);
    expect(text()).toContain("0 of 2");
    expect(text()).toContain("For all");
    expect(bar().main).toMatchObject({
      label: "Publish",
      unmet: "Still reading the files",
    });
    await press("1 file not added");
    expect(text()).toContain("This kind can't be added");
  });

  it("says why a pick failed, and keeps what it gave", async () => {
    state.picked = {
      files: [file("a.pdf")],
      turnedAway: [],
      failed: "Couldn't open one",
    };
    await list();
    await act(async () => bar().main.onPress());
    expect(errorToast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Couldn't open one" }),
    );
    expect(session.batch.getState().items).toHaveLength(1);
  });

  it("sets a detail for all of them from one pill", async () => {
    drafts = [draft("Exam 1"), draft("Exam 2")];
    await list();
    expect(text()).toContain("For all");
    expect(text()).toContain("2 files");
    await act(async () => pickerFor("Term")[0]!.props.onChange("Spring 2026"));
    expect(
      session.batch.getState().items.map(({ fields }) => fields.semester),
    ).toEqual(["Spring", "Spring"]);
  });

  it("asks of a file only what it is unsure of, and publishes the rest", async () => {
    drafts = [
      draft("Exam 1"),
      draft("Exam 2"),
      draft("Exam 3", {
        ...EXAM,
        semester: "Spring",
        year: 2024,
        unsure: ["semester"],
      }),
    ];
    await list();
    expect(text()).toContain("Check these");
    expect(bar().main.label).toBe("Publish 2");
    const [asked] = pickerFor("Term").filter(({ props }) => props.onAgree);
    expect(asked!.props.value).toBe("Spring 2024");
    await act(async () => asked!.props.onAgree());
    expect(text()).not.toContain("Check these");
    expect(bar().main.label).toBe("Publish 3");
    publish.mockReturnValue({
      published: drafts.map(({ id }) => ({ id })),
      failed: [],
    });
    await act(async () => bar().main.onPress());
    await settle();
    expect(publish).toHaveBeenCalledWith(drafts.map(({ id }) => id));
    expect(text()).toContain("No files added");
  });

  it("holds Publish for a lapsed chapter", async () => {
    state.hold = "Read only";
    drafts = [draft("Exam 1")];
    await list();
    expect(bar().main.unmet).toBe("Read only");
    expect(find("Add files")).toHaveLength(0);
  });

  it("selects with a hold, sets and removes the selected, and lets go of them", async () => {
    drafts = [draft("Exam 1"), draft("Exam 2"), draft("Exam 3")];
    await list();
    expect(find("Select Exam 2")).toHaveLength(0);
    await longPress("Exam 1");
    await press("Select Exam 2");
    expect(text()).toContain("For 2 selected");
    expect(text()).not.toContain("For all");
    await act(async () => pickerFor("Kind")[0]!.props.onChange("Quiz"));
    expect(
      session.batch
        .getState()
        .items.map(({ fields }) => fields.assignment_type),
    ).toEqual(["Quiz", "Quiz", "Exam"]);
    await press("More");
    state.ask.mockResolvedValueOnce(false);
    await press("Remove");
    expect(state.ask).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Remove 2 files?" }),
    );
    expect(session.batch.getState().items).toHaveLength(3);
    await press("More");
    await press("Remove");
    expect(session.batch.getState().items).toHaveLength(1);
    expect(text()).toContain("For all");
    await vi.waitFor(() =>
      expect(session.calls.remove.mock.calls).toEqual([[["Exam 1", "Exam 2"]]]),
    );
  });

  it("folds a long section", async () => {
    drafts = Array.from({ length: 12 }, (_, at) => draft(`Exam ${at + 1}`));
    await list();
    expect(text()).toContain("Exam 4");
    expect(text()).not.toContain("Exam 5");
    await press("Show 8 more");
    expect(text()).toContain("Exam 12");
  });

  it("tries a file again from where it says it wasn't added", async () => {
    vi.mocked(session.device.read).mockRejectedValueOnce(new Error("no"));
    session.batch.add([file("a.pdf")], null);
    await list();
    await press("1 file not added");
    await press("Try again: a.pdf");
    expect(session.batch.getState().items[0]!.stage).toBe("reading");
  });

  it("sorts once the member says yes to Frapp Intelligence", async () => {
    drafts = [draft("Exam 1")];
    await list();
    expect(find("Sort with Frapp Intelligence")).toHaveLength(0);
    const { batch } = session;
    const now = batch.getState();
    vi.spyOn(batch, "getState").mockReturnValue({ ...now, sorting: "ask" });
    const again = vi.spyOn(batch, "sortAgain").mockReturnValue(undefined);
    act(() => tree!.unmount());
    await list();
    state.yes.mockResolvedValueOnce(false);
    await press("Sort with Frapp Intelligence");
    expect(again).not.toHaveBeenCalled();
    state.yes.mockResolvedValueOnce(true);
    await press("Sort with Frapp Intelligence");
    expect(again).toHaveBeenCalledOnce();
  });

  it("is for whoever may upload", async () => {
    state.permissions = ["backwork:admin"];
    await list();
    expect(text()).toContain("Your role can't upload backwork");
    expect(bar()).toBeUndefined();
  });

  it("says when it is off the page, for a failure to be said elsewhere", async () => {
    await list();
    expect(state.setOnScreen).toHaveBeenLastCalledWith(true);
    act(() => tree!.unmount());
    expect(state.setOnScreen).toHaveBeenLastCalledWith(false);
  });
});

describe("one file, opened", () => {
  /** A read file with a name covered on its second page, saved as a draft. */
  const withName = async () => {
    vi.mocked(session.device.read).mockResolvedValue({
      hash: "h",
      pages: [
        { ...PAGE, chars: 900 },
        { ...PAGE, chars: 900 },
      ],
      found: { 2: [{ ...NAME, why: "member" }] },
      words: "",
      path: "a.pdf",
    });
    session.batch.add([file("a.pdf")], null);
    await settle();
    return session.batch.getState().items[0]!.id;
  };
  const boxes = () => session.batch.getState().items[0]!.boxes;

  it("is its pages, and its own title and details", async () => {
    drafts = [draft("Exam 1"), draft("Exam 2")];
    await open("draft-Exam 1");
    expect(text()).toContain("1 of 2");
    await act(() =>
      vi.waitFor(() =>
        expect(session.device.page).toHaveBeenCalledWith(
          expect.objectContaining({ name: "Exam 1.pdf" }),
          1,
          expect.anything(),
        ),
      ),
    );
    const [title] = tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "TextInput" &&
        node.props.accessibilityLabel === "Title",
    );
    act(() => title!.props.onChangeText("Midterm 1"));
    expect(session.batch.getState().items[0]!.fields.title).toBe("Midterm 1");
    expect(pickerFor("Kind")[0]!.props.value).toBe("Exam");
    // What the files share is on another screen, so it is here too.
    for (const shared of ["Class", "Professor", "Term"]) {
      expect(pickerFor(shared)).not.toHaveLength(0);
    }
  });

  it("goes to the next file from the bar", async () => {
    drafts = [draft("Exam 1"), draft("Exam 2")];
    await open("draft-Exam 2");
    await act(async () => bar().main.onPress());
    expect(router.setParams).toHaveBeenCalledWith({ file: "draft-Exam 1" });
  });

  it("takes a name's cover off with a tap, and puts it back", async () => {
    await open(await withName());
    await drawn();
    await press("Uncover");
    expect(boxes()[2] ?? []).toEqual([]);
    const [notice] = vi.mocked(toast).mock.calls.at(-1)!;
    expect(notice).toMatchObject({ line: "Name uncovered" });
    act(() => notice.action!.onAction!());
    expect(boxes()[2]).toEqual([NAME]);
  });

  it("covers what the next drag passes over, and no more", async () => {
    await open(await withName());
    await drawn();
    const layer = () =>
      tree!.root.findAll(
        (node) =>
          node.props.testID === "cover-layer" && typeof node.type === "string",
      );
    expect(layer()).toHaveLength(0);
    const cover = () =>
      bar().options.find(
        ({ label }: { label: string }) => label === "Cover a name",
      );
    await act(async () => cover().onPress());
    expect(bar()).toMatchObject({ onCancel: expect.any(Function) });
    expect(layer().length).toBeGreaterThan(0);
    const drag = tree!.root.findAll(
      ({ props }) => props.gesture?.config?.maxPointers === 1,
    )[0]!.props.gesture;
    // Zoomed in, the finger goes further over the screen than over the page.
    const at = { x: 200, y: 100, translationX: 600, translationY: 8 };
    act(() => drag.handlers.onBegin({ x: 50, y: 98 }));
    act(() => drag.handlers.onUpdate(at));
    act(() => drag.handlers.onEnd(at));
    expect(boxes()[1]).toHaveLength(1);
    expect(boxes()[1]![0]!.width).toBeGreaterThan(boxes()[1]![0]!.height);
    expect(boxes()[1]![0]!.x).toBeGreaterThan(0);
    expect(layer()).toHaveLength(0);

    // Armed again, a drag from a box moves it.
    const [before] = boxes()[1]!;
    await act(async () => cover().onPress());
    const again = tree!.root.findAll(
      ({ props }) => props.gesture?.config?.maxPointers === 1,
    )[0]!.props.gesture;
    const down = { x: 200, y: 160 };
    act(() => again.handlers.onBegin({ x: 200, y: 100 }));
    act(() => again.handlers.onEnd(down));
    expect(boxes()[1]).toHaveLength(1);
    expect(boxes()[1]![0]).toMatchObject({
      x: before!.x,
      width: before!.width,
    });
    expect(boxes()[1]![0]!.y).toBeGreaterThan(before!.y);
  });

  it("looks right from the bar, then opens the next one to check", async () => {
    drafts = [
      draft("Exam 1", { ...EXAM, pages_unchecked: true }),
      draft("Exam 2", { ...EXAM, pages_unchecked: true }),
      draft("Exam 3"),
    ];
    await open("draft-Exam 1");
    expect(bar().main.label).toBe("Looks right");
    await act(async () => bar().main.onPress());
    expect(session.batch.getState().items[0]!.look).toBe(false);
    expect(router.setParams).toHaveBeenCalledWith({ file: "draft-Exam 2" });
  });

  it("is removed from its menu, and goes back to the list", async () => {
    drafts = [draft("Exam 1")];
    await open("draft-Exam 1");
    await press("More for Exam 1");
    await press("Remove");
    expect(router.back).toHaveBeenCalled();
    expect(session.batch.getState().items).toHaveLength(0);
  });

  it("shows the words of a file that is only text", async () => {
    session.batch.add([file("notes.txt", "text/plain")], null);
    await open(session.batch.getState().items[0]!.id);
    expect(text()).toContain("Chapter one");
  });

  it("says so when it isn't there any more", async () => {
    await open("file-99");
    expect(text()).toContain("No preview of this file");
  });
});
