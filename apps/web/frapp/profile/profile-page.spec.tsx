import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FrappClientProvider } from "@repo/hooks";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import { nameCardColour } from "@repo/hooks/name-card";
import { OWN_PROFILE_WORDS } from "@repo/hooks/own-profile";
import {
  birthdayDraftProblem,
  GRADUATION_YEAR_MESSAGE,
  PHONE_INVALID_MESSAGE,
} from "@repo/validation";
import { Toaster } from "@repo/ui/web/toast";
import { goBack, inShell, shown, spotOf } from "@/tests/in-shell";
import { moveTo } from "../shell/screen-history";
import { ProfilePage } from "./profile-page";

/**
 * Your own Profile (#6454, 3D5; R9bBeside, R9bStatus, R9bEdit, R9bLeave,
 * R9bDraft, R9bPhones): status under your name, Edit profile behind "...",
 * a missing fact reads Add, Save sends only what changed, the X with a
 * change asks first and names it, and leaving any other way keeps the draft.
 */

const state = vi.hoisted(() => ({
  dir: undefined as unknown,
  me: undefined as Record<string, unknown> | undefined,
  member: undefined as Record<string, unknown> | undefined,
  save: vi.fn(),
  saving: false,
  settings: vi.fn(),
  settingsData: { status: "online" } as Record<string, unknown>,
  requestPhotoUrl: vi.fn(),
  confirmPhoto: vi.fn(),
  removePhoto: vi.fn(),
  put: vi.fn(),
  downscale: vi.fn(),
  pickable: [] as Record<string, unknown>[],
  pick: vi.fn(),
  fields: [] as Record<string, unknown>[],
  saveFields: vi.fn(),
  nickname: { shown: false, value: null as string | null },
  saveNickname: vi.fn(),
  setRoles: vi.fn(),
  give: vi.fn(),
}));

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => pointWords.current,
  pointWordsOf: () => pointWords.current,
}));

vi.mock("../directory/use-chapter-directory", () => ({
  useChapterDirectory: () => state.dir,
}));
// Points and Hours are off here: their tabs have their own spec
// (`profile-records.spec.tsx`).
vi.mock("../chat/chapter-modules", () => ({
  useChapterModules: () => ({ status: "ready", isEnabled: () => false }),
}));
vi.mock("@/lib/downscale-image", () => ({ downscaleImage: state.downscale }));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useCurrentUser: () => ({ data: state.me, isError: false }),
  useMemberByUserId: () => ({ data: state.member }),
  useMemberDisplayNames: () => ({
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
  useUserSettings: () => ({ data: state.settingsData }),
  useUpdateUserSettings: () => ({
    mutate: state.settings,
    mutateAsync: state.settings,
    isPending: false,
  }),
  useActiveChapterId: () => "chapter-1",
  useRequestAvatarUploadUrl: () => ({ mutateAsync: state.requestPhotoUrl }),
  useConfirmAvatar: () => ({ mutateAsync: state.confirmPhoto }),
  useRemoveAvatar: () => ({ mutate: state.removePhoto }),
  putSignedUpload: state.put,
  // Pick your roles (#7898 row 2): the roles the chapter lets you pick.
  usePickableRoles: () => ({
    roles: state.pickable,
    heldKnown: true,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useSetPickedRole: () => ({ mutateAsync: state.pick, isPending: false }),
}));
// The Roles list on yourself is the Directory's (`@repo/hooks/member-roles`),
// which reads the write where it lives.
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useUpdateMemberRoles: () => ({
    mutateAsync: state.setRoles,
    isPending: false,
  }),
  useGiveRole: () => ({ mutateAsync: state.give, isPending: false }),
}));
// Your More details (#7898 row 3).
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  usePermissionList: () => ["members:view"],
  useUpdateUser: () => ({ mutateAsync: state.save, isPending: state.saving }),
}));
vi.mock("@repo/hooks/use-nickname", () => ({
  useOwnNicknameRow: () => ({
    ...state.nickname,
    label: "Nickname",
    pending: false,
    save: state.saveNickname,
  }),
}));
vi.mock("@repo/hooks/own-custom-fields", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/own-custom-fields")>()),
  useOwnCustomFields: () => ({ data: state.fields }),
  useUpdateOwnCustomFields: () => ({
    mutateAsync: state.saveFields,
    isPending: false,
  }),
}));

const MAYA = {
  id: "22222222-2222-4222-8222-222222222222",
  display_name: "Maya Kim",
  first_name: "Maya",
  last_name: "Kim",
  email: "maya.kim@example.edu",
  phone: "+15185550117",
  major: "Computer Science",
  bio: "Sophomore from Rochester.",
  graduation_year: 2028,
  birthday_month: 3,
  birthday_day: 4,
  birthday_visibility: "nobody",
};

function dir(overrides: Record<string, unknown> = {}) {
  const roles = ["rec", "intra", "a", "b", "c"].map((id) => ({
    id,
    name: `Role ${id}`,
  }));
  const fake = {
    viewerId: MAYA.id,
    chapterName: "Northfield",
    classWord: "Pledge class",
    classNameOf: (id: string | null) => (id === "c1" ? "Fall 2025" : null),
    can: { invite: false, giveRole: false, seesPhoneReach: false },
    roles,
    givableRoles: [],
    heldRolesOf: (ids: readonly string[]) =>
      roles.filter((role) => ids.includes(role.id)),
    ...overrides,
  };
  // The rank rules (`useDirectory`'s own spec proves them): by default you
  // may give yourself every role you may give at all.
  return {
    givableRolesFor: () => fake.givableRoles,
    takeableRolesFor: () => fake.givableRoles,
    ...fake,
  } as never;
}

const Providers = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>
    <FrappClientProvider client={{} as never}>{children}</FrappClientProvider>
  </QueryClientProvider>
);

/** Your Profile, as a link opens it: at the side of the Directory. */
function open(overrides: Record<string, unknown> = {}, at = "/profile") {
  state.dir = dir(overrides);
  return inShell({
    at,
    wrapper: Providers,
    draw: ({ address }) =>
      address.startsWith("/profile") ? <ProfilePage /> : <p>At {address}</p>,
  });
}

/** The ways out of a form that go to your Profile, asking nothing. */
const WAYS_BACK: [string, () => Promise<unknown>][] = [
  ["Back", goBack],
  [
    "Escape",
    () => {
      // A field keeps it while something is typed there.
      (document.activeElement as HTMLElement).blur();
      return userEvent.keyboard("{Escape}");
    },
  ],
  [
    "its arrow",
    () => userEvent.click(screen.getByRole("button", { name: /^Back to/ })),
  ],
];
const closeIt = () =>
  userEvent.click(screen.getByRole("button", { name: /^Close/ }));
const yourPage = () => screen.findByRole("heading", { name: "Maya Kim" });

beforeEach(() => {
  state.me = { ...MAYA };
  state.member = {
    id: "m-maya",
    user_id: MAYA.id,
    role_ids: ["rec", "intra", "a", "b", "c"],
    pledge_class_id: "c1",
    order_number: 4,
    is_alumni: false,
  };
  state.save.mockReset().mockResolvedValue({});
  state.saving = false;
  state.settings.mockReset().mockResolvedValue({});
  state.settingsData = { status: "online" };
  state.requestPhotoUrl.mockReset().mockResolvedValue({
    upload_url: "https://upload.test/photo",
    storage_path: "chapters/chapter-1/profiles/me/photo.jpg",
  });
  state.confirmPhoto.mockReset().mockResolvedValue({});
  state.removePhoto.mockReset();
  state.put.mockReset().mockResolvedValue(undefined);
  state.downscale
    .mockReset()
    .mockImplementation(
      async (image: { body: File; filename: string; contentType: string }) =>
        image,
    );
  state.pickable = [];
  state.pick.mockReset().mockResolvedValue({});
  state.fields = [];
  state.nickname = { shown: false, value: null };
  state.saveFields.mockReset().mockResolvedValue([]);
  state.setRoles.mockReset().mockResolvedValue({});
  dropAllKeptDrafts();
});

describe("your page", () => {
  it("stands at the side of the page it is over, and its X leaves that page", async () => {
    open();
    expect(spotOf(screen.getByRole("heading", { name: "Maya Kim" }))).toBe(
      "side",
    );
    expect(spotOf(screen.getByText("At /members"))).toBe("middle");
    await userEvent.click(screen.getByRole("button", { name: /^Close/ }));
    await waitFor(() =>
      expect(shown()).toMatchObject({ address: "/members", over: null }),
    );
  });

  it("leads with your card, cut from the color behind your letters", () => {
    const { container } = open();
    expect(container.querySelector(".ui-name-card-frame")).toHaveClass(
      `ui-name-card-frame--color-${nameCardColour(MAYA.id)}`,
    );
  });

  it("draws your name, class, status, bio, roles cut at three and your facts", () => {
    open();
    expect(screen.getByRole("heading", { name: "Maya Kim" })).toBeTruthy();
    // Your class once, as a plain fact (#7898 row 10): no lock, no pencil
    // (Paul, 2026-12-14).
    expect(screen.getAllByText("Fall 2025")).toHaveLength(1);
    expect(
      screen.queryByRole("button", { name: "Set by your chapter" }),
    ).toBeNull();
    expect(screen.getByRole("button", { name: "Status: Online" })).toBeTruthy();
    // On the name card: what you study, your bio, three roles then the rest.
    expect(screen.getByText("Computer Science, 2028")).toBeTruthy();
    expect(screen.getByText("Sophomore from Rochester.")).toBeTruthy();
    expect(screen.getByText("Role a")).toBeTruthy();
    expect(screen.queryByText(/Role b/)).toBeNull();
    expect(screen.getByText("2 more")).toBeTruthy();
    // The class alone: the typed number is not shown since #6529.
    expect(screen.queryByText(/number 4/)).toBeNull();
    expect(screen.getByText("Computer Science")).toBeTruthy();
    // A birthday nobody else sees says so with a symbol, not words.
    expect(screen.queryByText(/Only you/)).toBeNull();
    expect(screen.getByRole("button", { name: "Only you" })).toBeTruthy();
    expect(screen.getByText("(518) 555-0117")).toBeTruthy();
  });

  it("opens the rest of your roles on the card, and folds them again (#9149)", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: "2 more" }));
    expect(screen.getByText("Role b")).toBeTruthy();
    expect(screen.getByText("Role c")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(screen.getByRole("button", { name: /fewer/i }));
    expect(screen.queryByText("Role b")).toBeNull();
  });

  it("has no Edit button on the page: Edit and status are behind the gear (Paul, 2026-12-14)", async () => {
    const user = userEvent.setup();
    open();
    expect(screen.queryByRole("button", { name: "Edit profile" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^More/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Profile settings" }));
    const menu = screen.getByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["Edit profile", "Set a status"]);
  });

  it("each fact you change is a row that opens Edit profile on its field", async () => {
    const user = userEvent.setup();
    open();
    await user.click(
      screen.getByRole("button", { name: "Major: Computer Science" }),
    );
    expect(screen.getByRole("heading", { name: "Edit profile" })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText("Major"));
  });

  it("your email is plain, not a row to press", () => {
    open();
    expect(screen.getByText("maya.kim@example.edu")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Email:/ })).toBeNull();
  });

  it("a new member's missing facts are left out, with no zeros (Paul, 2026-12-14)", async () => {
    const user = userEvent.setup();
    state.me = {
      id: MAYA.id,
      display_name: "Dylan Frost",
      first_name: "Dylan",
      last_name: "Frost",
    };
    open();
    expect(screen.queryAllByRole("button", { name: /: Add$/ })).toEqual([]);
    expect(screen.queryByText("Major")).toBeNull();
    expect(screen.queryByText("Bio")).toBeNull();
    expect(screen.queryByText("0")).toBeNull();
    // Edit profile, in the gear, still reaches every field.
    await user.click(screen.getByRole("button", { name: "Profile settings" }));
    await user.click(screen.getByRole("menuitem", { name: "Edit profile" }));
    expect(screen.getByLabelText("Major")).toBeTruthy();
  });

  it("the status under your name sets one of the four", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: "Status: Online" }));
    await user.click(screen.getByRole("menuitemcheckbox", { name: /Idle/ }));
    expect(state.settings).toHaveBeenCalledWith({
      status: "idle",
      status_expires_at: null,
    });
  });

  it("Do Not Disturb asks how long, and sends when it ends (R15Profile)", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: "Status: Online" }));
    await user.click(screen.getByRole("menuitem", { name: /Do Not Disturb/ }));
    expect(
      screen.getByRole("menuitem", { name: /Until I turn it off/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: /Until tomorrow/ }),
    ).toBeInTheDocument();
    const before = Date.now();
    screen.getByRole("menuitem", { name: /For 1 hour/ }).focus();
    await user.keyboard("{Enter}");
    const [body] = state.settings.mock.calls.at(-1)!;
    expect(body.status).toBe("dnd");
    const ends = Date.parse(body.status_expires_at);
    expect(ends - before).toBeGreaterThanOrEqual(3_599_000);
    expect(ends - before).toBeLessThan(3_700_000);
  });

  it("says Do Not Disturb is chosen, though its row opens the lengths", async () => {
    const user = userEvent.setup();
    state.settingsData = { status: "dnd" };
    open();
    await user.click(screen.getByRole("button", { name: /^Status: / }));
    expect(
      screen.getByRole("menuitem", { name: /Do Not Disturb.*, chosen$/ }),
    ).toBeInTheDocument();
  });

  it("the status chip says when it ends (R15Profile)", () => {
    const ends = new Date(Date.now() + 3_600_000);
    state.settingsData = {
      status: "online",
      custom_status: "At practice",
      custom_status_expires_at: ends.toISOString(),
    };
    open();
    const chip = screen.getByRole("button", {
      name: /^Status: At practice · Until /,
    });
    expect(chip).toHaveTextContent(/At practice · Until /);
  });

  it("a custom status saves with when it clears", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: "Status: Online" }));
    await user.click(
      screen.getByRole("menuitem", { name: "Set a custom status" }),
    );
    await user.type(screen.getByLabelText("Status"), "At practice till 6");
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(state.settings).toHaveBeenCalledWith({
      custom_status: "At practice till 6",
      custom_status_expires_at: expect.any(String),
    });
  });

  it("a status that didn't save stays open, and Try again sends what is typed by then", async () => {
    const user = userEvent.setup();
    state.settings.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    open();
    render(<Toaster />);
    await user.click(screen.getByRole("button", { name: "Status: Online" }));
    await user.click(
      screen.getByRole("menuitem", { name: "Set a custom status" }),
    );
    await user.type(screen.getByLabelText("Status"), "At practice till 6");
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(
      await screen.findByText("Your status didn't change. No connection."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Status")).toHaveValue("At practice till 6");
    await user.type(screen.getByLabelText("Status"), ":30");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.settings).toHaveBeenCalledTimes(2);
    expect(state.settings.mock.calls[1]![0]).toMatchObject({
      custom_status: "At practice till 6:30",
    });
    await waitFor(() =>
      expect(screen.queryByText(/Your status didn't change/)).toBeNull(),
    );
    expect(screen.queryByLabelText("Status")).toBeNull();
  });

  it("holds custom status open while it saves", async () => {
    const user = userEvent.setup();
    state.settings.mockReturnValueOnce(new Promise(() => undefined));
    open();
    await user.click(screen.getByRole("button", { name: "Status: Online" }));
    await user.click(
      screen.getByRole("menuitem", { name: "Set a custom status" }),
    );
    await user.type(screen.getByLabelText("Status"), "At practice");
    await user.click(screen.getByRole("button", { name: "Done" }));
    await user.keyboard("{Escape}");
    expect(screen.getByLabelText("Status")).toHaveValue("At practice");
    expect(screen.queryByText("Discard your changes?")).toBeNull();
  });

  it("closes custom status on Escape when untouched and asks before discarding a typed line", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: "Status: Online" }));
    await user.click(
      screen.getByRole("menuitem", { name: "Set a custom status" }),
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Status: Online" }));
    await user.click(
      screen.getByRole("menuitem", { name: "Set a custom status" }),
    );
    await user.type(screen.getByLabelText("Status"), "At practice");
    await user.keyboard("{Escape}");
    expect(
      screen.getByRole("dialog", { name: "Discard your changes?" }),
    ).toBeInTheDocument();
  });
});

describe("your photo", () => {
  async function photoMenu() {
    const user = userEvent.setup();
    open();
    // The photo is its own button: a press opens Change photo's rows.
    await user.click(screen.getByRole("button", { name: "Change photo" }));
    return user;
  }

  it("with a photo, Change photo opens Upload and Remove, and Remove removes it", async () => {
    state.me = { ...MAYA, avatar_url: "https://storage.test/me.jpg" };
    const user = await photoMenu();
    const items = screen
      .getAllByRole("menuitem")
      .map((item) => item.textContent);
    expect(items).toEqual(["Upload a photo", "Remove photo"]);
    screen.getByRole("menuitem", { name: "Remove photo" }).focus();
    await user.keyboard("{Enter}");
    expect(state.removePhoto).toHaveBeenCalledTimes(1);
  });

  it("an image goes up in the three steps: ask for a place, put it, confirm", async () => {
    const user = userEvent.setup();
    open();
    const file = new File(["img"], "me.png", { type: "image/png" });
    await user.upload(screen.getByLabelText("Upload a photo"), file);
    expect(state.downscale).toHaveBeenCalled();
    expect(state.requestPhotoUrl).toHaveBeenCalledWith({
      filename: "me.png",
      content_type: "image/png",
      size_bytes: 3,
    });
    expect(state.put).toHaveBeenCalledWith({
      signedUrl: "https://upload.test/photo",
      body: file,
      contentType: "image/png",
    });
    expect(state.confirmPhoto).toHaveBeenCalledWith(
      "chapters/chapter-1/profiles/me/photo.jpg",
    );
    // In that order.
    expect(state.requestPhotoUrl.mock.invocationCallOrder[0]).toBeLessThan(
      state.put.mock.invocationCallOrder[0]!,
    );
    expect(state.put.mock.invocationCallOrder[0]).toBeLessThan(
      state.confirmPhoto.mock.invocationCallOrder[0]!,
    );
  });
});

describe("a custom status's Clear after", () => {
  async function openLine() {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: /^Status: / }));
    await user.click(
      screen.getByRole("menuitem", { name: "Set a custom status" }),
    );
    return user;
  }

  it("an unchanged Done just closes, keeping a line that doesn't clear", async () => {
    state.settingsData = {
      status: "online",
      custom_status: "At practice",
      custom_status_expires_at: null,
    };
    const user = await openLine();
    // What is stored shows: this line never clears.
    expect(
      screen.getByRole("button", { name: "Clear after Don't clear" }),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(state.settings).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a changed Clear after alone is written", async () => {
    state.settingsData = {
      status: "online",
      custom_status: "At practice",
      custom_status_expires_at: null,
    };
    const user = await openLine();
    await user.click(
      screen.getByRole("button", { name: "Clear after Don't clear" }),
    );
    await user.click(screen.getByRole("option", { name: "1 hour" }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(state.settings).toHaveBeenCalledWith({
      custom_status: "At practice",
      custom_status_expires_at: expect.any(String),
    });
  });
});

describe("Edit profile", () => {
  async function edit() {
    const user = userEvent.setup();
    const view = open();
    await user.click(screen.getByRole("button", { name: "Profile settings" }));
    await user.click(screen.getByRole("menuitem", { name: "Edit profile" }));
    return { user, view };
  }

  it("opens in the same pane and sends only what changed", async () => {
    const { user } = await edit();
    const major = screen.getByLabelText("Major");
    await user.clear(major);
    await user.type(major, "Economics");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(state.save).toHaveBeenCalledWith({ major: "Economics" });
  });

  it("keeps Save greyed until something changed, and closes once it is saved", async () => {
    let land = () => {};
    state.save.mockReturnValueOnce(
      new Promise<void>((resolve) => (land = resolve)),
    );
    const { user } = await edit();
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toHaveAccessibleDescription("Nothing changed");
    await user.type(screen.getByLabelText("Major"), " and Economics");
    expect(save).not.toHaveAccessibleDescription();
    await user.click(save);
    // It waits for the save, then goes.
    expect(screen.getByRole("heading", { name: "Edit profile" })).toBeTruthy();
    await act(async () => land());
    await yourPage();
    expect(shown().address).toBe("/profile");
  });

  it("stays open on a failed save, and Try again sends what it says by then", async () => {
    state.save.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const { user } = await edit();
    render(<Toaster />);
    const major = screen.getByLabelText("Major");
    await user.type(major, " and Econ");
    await user.click(screen.getByRole("button", { name: "Save" }));
    const again = await screen.findByRole("button", { name: "Try again" });
    expect(major).toHaveValue("Computer Science and Econ");
    await user.type(major, "omics");
    await user.click(again);
    expect(state.save).toHaveBeenLastCalledWith({
      major: "Computer Science and Economics",
    });
    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: "Edit profile" }),
      ).toBeNull(),
    );
  });

  it("says it saved, and offers no Try again for a save that can't win", async () => {
    state.save.mockRejectedValueOnce({ statusCode: 403, message: "No" });
    const { user } = await edit();
    render(<Toaster />);
    // Opened fresh: no draft came back.
    expect(screen.queryByText("Draft restored")).toBeNull();
    await user.type(screen.getByLabelText("Major"), "s");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(
      await screen.findByText(new RegExp(OWN_PROFILE_WORDS.saveFailed)),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(OWN_PROFILE_WORDS.saved)).toBeTruthy();
  });

  it("shows Save busy while it saves", async () => {
    state.saving = true;
    await edit();
    expect(screen.getByRole("button", { name: "Save" })).toHaveAttribute(
      "aria-busy",
      "true",
    );
  });

  it("sends each field as itself", async () => {
    state.me = { ...MAYA, graduation_year: 2020, birthday_year: 2002 };
    const { user } = await edit();
    const fill = async (label: string, value: string) => {
      await user.clear(screen.getByLabelText(label));
      await user.type(screen.getByLabelText(label), value);
    };
    await fill("First name", "May");
    await fill("Last name", "Kimura");
    await fill("Phone", "5185550199");
    // Written the way it reads as it is typed.
    expect(screen.getByLabelText("Phone")).toHaveValue("(518) 555-0199");
    await fill("Major", "Economics");
    await fill("Graduating", "2021");
    await fill("Day", "9");
    await fill("Year, optional", "2001");
    await user.click(
      screen.getByRole("switch", { name: OWN_PROFILE_WORDS.shareBirthday }),
    );
    await fill("Bio", "Hello.");
    await fill("Pronouns", "she/her");
    await fill("City", "Troy");
    await fill("Company", "Acme");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(state.save).toHaveBeenCalledWith({
      first_name: "May",
      last_name: "Kimura",
      phone: "+15185550199",
      major: "Economics",
      graduation_year: 2021,
      birthday_month: 3,
      birthday_day: 9,
      birthday_year: 2001,
      birthday_visibility: "chapter",
      bio: "Hello.",
      pronouns: "she/her",
      current_city: "Troy",
      current_company: "Acme",
    });
  });

  it("says a wrong birthday under Birthday once Save is pressed", async () => {
    const { user } = await edit();
    await user.clear(screen.getByLabelText("Day"));
    await user.type(screen.getByLabelText("Day"), "45");
    const problem = birthdayDraftProblem(3, 45, null);
    expect(screen.queryByText(problem!.message)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(state.save).not.toHaveBeenCalled();
    const day = screen.getByLabelText("Day");
    expect(day).toHaveAttribute("aria-invalid", "true");
    expect(day).toHaveAccessibleDescription(problem!.message);
    expect(screen.getByLabelText(/^Year/)).not.toHaveAttribute("aria-invalid");
  });

  it.each([
    ["Phone", "555", PHONE_INVALID_MESSAGE],
    ["Graduating", "28", GRADUATION_YEAR_MESSAGE],
  ])("says what is wrong with %s under it", async (name, value, message) => {
    const { user } = await edit();
    const row = screen.getByLabelText(name);
    await user.clear(row);
    await user.type(row, value);
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(state.save).not.toHaveBeenCalled();
    expect(row).toHaveAccessibleDescription(message);
  });

  it("changes your photo from here as from your page", async () => {
    const { user } = await edit();
    await user.click(screen.getByRole("button", { name: "Change photo" }));
    expect(
      screen.getByRole("menuitem", { name: "Upload a photo" }),
    ).toBeTruthy();
  });

  it("a restored draft put back as it was just closes on Save", async () => {
    const { user, view } = await edit();
    await user.type(screen.getByLabelText("Major"), "s");
    view.unmount();
    open();
    await user.type(screen.getByLabelText("Major"), "{Backspace}");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(state.save).not.toHaveBeenCalled();
    await yourPage();
  });

  it("closing the tab asks only while something would be lost", async () => {
    const leaving = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const { user } = await edit();
    expect(leaving()).toBe(false);
    await user.type(screen.getByLabelText("Major"), "s");
    expect(leaving()).toBe(true);
    await user.type(screen.getByLabelText("Major"), "{Backspace}");
    expect(leaving()).toBe(false);
  });

  it("writes a local phone number the way it reads once the field is left", async () => {
    const { user } = await edit();
    const phone = screen.getByLabelText("Phone");
    await user.clear(phone);
    await user.type(phone, "5550142");
    await user.tab();
    expect(phone).toHaveValue("555-0142");
  });

  it("refuses a cleared first name on the field", async () => {
    const { user } = await edit();
    await user.clear(screen.getByLabelText("First name"));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(state.save).not.toHaveBeenCalled();
    expect(screen.getByText("Your name can't be empty.")).toBeTruthy();
  });

  it("its X with a change asks first, naming it; Keep editing keeps it", async () => {
    const { user } = await edit();
    await user.type(screen.getByLabelText("Major"), " and Economics");
    await closeIt();
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Discard your changes?")).toBeTruthy();
    expect(
      within(dialog).getByText("You changed your major and have not saved it."),
    ).toBeTruthy();
    await user.click(
      within(dialog).getByRole("button", { name: "Keep editing" }),
    );
    expect((screen.getByLabelText("Major") as HTMLInputElement).value).toBe(
      "Computer Science and Economics",
    );
    await closeIt();
    await user.click(screen.getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(shown().address).toBe("/members"));
    // Thrown away, not kept: Profile no longer opens on it.
    cleanup();
    open();
    expect(screen.queryByText("Draft restored")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Edit profile" })).toBeNull();
  });

  it.each(WAYS_BACK)(
    "%s goes to your Profile, and keeps what was typed",
    async (_way, leave) => {
      const { user } = await edit();
      expect(shown().address).toBe("/profile?open=edit");
      await user.type(screen.getByLabelText("Major"), " and Economics");
      await leave();
      await yourPage();
      expect(shown()).toMatchObject({
        address: "/profile",
        over: { address: "/members" },
      });
      expect(screen.queryByRole("dialog")).toBeNull();
      await user.click(
        screen.getByRole("button", { name: "Profile settings" }),
      );
      await user.click(screen.getByRole("menuitem", { name: "Edit profile" }));
      expect(screen.getByText("Draft restored")).toBeTruthy();
      expect(screen.getByLabelText("Major")).toHaveValue(
        "Computer Science and Economics",
      );
    },
  );

  it("goes to your Profile from a link straight to it", async () => {
    open({}, "/profile?open=edit");
    await userEvent.click(screen.getByRole("button", { name: /^Back to/ }));
    await yourPage();
    expect(shown().address).toBe("/profile");
  });

  it("has no way to your Profile over an event a link opened", async () => {
    open({}, "/events?event=e1");
    act(() => moveTo("/profile?open=edit", { key: "event:e1", mode: "push" }));
    expect(await screen.findByLabelText("Major")).toBeTruthy();
    // The event is beside it, so its X is the one way out.
    expect(screen.queryByRole("button", { name: /^Back to/ })).toBeNull();
    await closeIt();
    await waitFor(() => expect(shown().address).toBe("/events?event=e1"));
  });

  it("goes to your Profile from a draft it opened on, and stays there", async () => {
    const { user, view } = await edit();
    await user.type(screen.getByLabelText("Major"), "s");
    view.unmount();
    open();
    expect(screen.getByText("Draft restored")).toBeTruthy();
    await goBack();
    await yourPage();
    expect(screen.queryByText("Draft restored")).toBeNull();
  });

  it("left while it saves, closes nothing else, and says a failure", async () => {
    let refuse: (error: unknown) => void = () => {};
    state.save.mockReturnValueOnce(
      new Promise((_resolve, reject) => (refuse = reject)),
    );
    const { user } = await edit();
    render(<Toaster />);
    await user.type(screen.getByLabelText("Major"), "s");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await goBack();
    await act(async () => refuse({ statusCode: 403, message: "No" }));
    expect(
      await screen.findByText(new RegExp(OWN_PROFILE_WORDS.saveFailed)),
    ).toBeTruthy();
    expect(shown().address).toBe("/profile");
  });

  it("leaving keeps the draft: coming back reopens it with Draft restored", async () => {
    const { user, view } = await edit();
    await user.type(screen.getByLabelText("Major"), " and Economics");
    view.unmount();
    open();
    expect(screen.getByText("Draft restored")).toBeTruthy();
    expect((screen.getByLabelText("Major") as HTMLInputElement).value).toBe(
      "Computer Science and Economics",
    );
    await user.click(screen.getByRole("button", { name: "Discard" }));
    expect((screen.getByLabelText("Major") as HTMLInputElement).value).toBe(
      "Computer Science",
    );
  });

  it("a kept draft follows a field another device changed, keeping only real edits", async () => {
    const { user, view } = await edit();
    // A stray space is no edit; a new line in the bio is one.
    await user.type(screen.getByLabelText("Major"), " ");
    await user.type(screen.getByLabelText("Bio"), " Go Frapp.");
    view.unmount();
    state.me = {
      ...MAYA,
      phone: "+15185550199",
      major: "Economics",
      bio: "Junior from Rochester.",
    };
    open();
    expect((screen.getByLabelText("Phone") as HTMLInputElement).value).toBe(
      "(518) 555-0199",
    );
    // Without the rebase the old "Computer Science " would stay and a Save
    // would write it back over the other device's change.
    expect((screen.getByLabelText("Major") as HTMLInputElement).value).toBe(
      "Economics",
    );
    expect((screen.getByLabelText("Bio") as HTMLTextAreaElement).value).toBe(
      "Sophomore from Rochester. Go Frapp.",
    );
  });

  it("No birthday clears month, day and year together", async () => {
    state.me = { ...MAYA, birthday_year: 2006 };
    const { user } = await edit();
    await user.click(screen.getByRole("button", { name: "Month, March" }));
    await user.click(screen.getByRole("option", { name: "No birthday" }));
    expect(screen.queryByLabelText("Day")).toBeNull();
    expect(screen.queryByLabelText("Year, optional")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(state.save).toHaveBeenCalledWith({
      birthday_month: null,
      birthday_day: null,
      birthday_year: null,
    });
  });

  it("City and Company show from the graduation year on, and stay while cleared", async () => {
    const { user } = await edit();
    // Graduating 2028: not yet.
    expect(screen.queryByLabelText("City")).toBeNull();
    const year = screen.getByLabelText("Graduating");
    await user.clear(year);
    await user.type(year, "2024");
    expect(screen.getByLabelText("City")).toBeTruthy();
    cleanup();
    dropAllKeptDrafts();
    state.me = { ...MAYA, current_city: "Boston" };
    const again = await edit();
    const city = screen.getByLabelText("City");
    await again.user.clear(city);
    // Cleared mid-edit, the field stays so the member can see what they did.
    expect(screen.getByLabelText("City")).toBeTruthy();
    await again.user.click(screen.getByRole("button", { name: "Save" }));
    expect(state.save).toHaveBeenCalledWith({ current_city: "" });
  });

  it("a name the chapter set is a plain fact with a lock, not a greyed field (#7898 row 11)", async () => {
    state.me = { ...MAYA, display_name_locked: true };
    await edit();
    expect(screen.queryByLabelText("First name")).toBeNull();
    expect(screen.getByText("Maya Kim")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Set by your chapter" }),
    ).toBeTruthy();
    expect(screen.queryByText(/can't/)).toBeNull();
  });

  it("Add role shows only for someone who may give roles, on the name card", async () => {
    const user = userEvent.setup();
    open({
      can: { invite: false, giveRole: true, seesPhoneReach: false },
      givableRoles: [{ id: "x", name: "Social" }],
    });
    await user.click(screen.getByRole("button", { name: "2 more" }));
    expect(screen.getByRole("button", { name: "Add role" })).toBeTruthy();
  });

  it("Add role stays away when the rank rules leave you no role to give yourself", () => {
    const givableRolesFor = vi.fn(() => []);
    open({
      can: { invite: false, giveRole: true, seesPhoneReach: false },
      givableRoles: [{ id: "x", name: "Social" }],
      givableRolesFor,
    });
    expect(screen.queryByRole("button", { name: "Add role" })).toBeNull();
    // Asked about you by your user id, which the rank rules' "you always
    // reach yourself" compares against the viewer.
    expect(givableRolesFor).toHaveBeenCalledWith(
      expect.objectContaining({ userId: MAYA.id }),
    );
  });
});

describe("Pick your roles (#7898 row 2)", () => {
  it("is in the gear only while your chapter offers a role to pick, and joins or leaves", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: "Profile settings" }));
    expect(
      screen.queryByRole("menuitem", { name: "Pick your roles" }),
    ).toBeNull();
    cleanup();
    state.pickable = [
      { id: "intra", name: "Intramurals", held: true, joinable: true },
      { id: "games", name: "Video games", held: false, joinable: true },
    ];
    open();
    await user.click(screen.getByRole("button", { name: "Profile settings" }));
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual(["Edit profile", "Set a status", "Pick your roles"]);
    await user.click(screen.getByRole("menuitem", { name: "Pick your roles" }));
    const dialog = screen.getByRole("dialog", { name: "Pick your roles" });
    expect(
      within(dialog).getByRole("checkbox", { name: "Intramurals" }),
    ).toBeChecked();
    await user.click(
      within(dialog).getByRole("checkbox", { name: "Video games" }),
    );
    expect(state.pick).toHaveBeenCalledWith({ id: "games", join: true });
    await user.click(
      within(dialog).getByRole("checkbox", { name: "Intramurals" }),
    );
    expect(state.pick).toHaveBeenLastCalledWith({ id: "intra", join: false });
  });
});

describe("Add role on yourself (#7898 row 2)", () => {
  it("an officer who holds no roles still finds Add role on the card", async () => {
    const user = userEvent.setup();
    state.member = { ...state.member!, role_ids: [] };
    open({
      can: { invite: false, giveRole: true, seesPhoneReach: false },
      givableRoles: [{ id: "x", name: "Social" }],
    });
    await user.click(screen.getByRole("button", { name: "Add role" }));
    expect(screen.getByRole("dialog", { name: "Roles" })).toBeTruthy();
  });

  it("opens the Roles list on your own member", async () => {
    const user = userEvent.setup();
    open({
      can: { invite: false, giveRole: true, seesPhoneReach: false },
      roles: ["rec", "intra", "a", "b", "c", "x"].map((id) => ({
        id,
        name: id === "x" ? "Social" : `Role ${id}`,
      })),
      givableRoles: [{ id: "x", name: "Social" }],
    });
    await user.click(screen.getByRole("button", { name: "2 more" }));
    await user.click(screen.getByRole("button", { name: "Add role" }));
    const dialog = screen.getByRole("dialog", { name: "Roles" });
    state.give.mockResolvedValue([
      { member_id: "m-maya", outcome: "given", message: "Given" },
    ]);
    await user.click(within(dialog).getByRole("checkbox", { name: "Social" }));
    // A give adds the one role on the server, never a whole list.
    expect(state.give).toHaveBeenCalledWith({
      role_id: "x",
      member_ids: ["m-maya"],
    });
    expect(state.setRoles).not.toHaveBeenCalled();
  });
});

describe("your More details (#7898 row 3)", () => {
  const FIELDS = [
    {
      field_id: "f-shirt",
      key: "shirt",
      label: "T-shirt size",
      type: "select",
      visibility: "chapter",
      required: false,
      choices: ["S", "M", "L"],
      max_length: null,
      value: "M",
    },
    {
      field_id: "f-allergy",
      key: "allergy",
      label: "Allergies",
      type: "text",
      visibility: "exec",
      required: false,
      choices: null,
      max_length: null,
      value: null,
    },
  ];

  it("saves a pick on the pick, and a typed field from the form Edit profile has", async () => {
    const user = userEvent.setup();
    state.fields = FIELDS;
    open();
    // In the one card, with no heading of their own (Paul, 2026-12-14).
    const details = screen.getByRole("list", { name: "About you" });
    // Fewer than the whole chapter see it: a symbol says who.
    expect(
      within(details).getByRole("button", { name: "Officers see this" }),
    ).toBeTruthy();
    await user.click(
      within(details).getByRole("button", { name: "T-shirt size, M" }),
    );
    await user.click(screen.getByRole("option", { name: "L" }));
    expect(state.saveFields).toHaveBeenCalledWith([
      { field_id: "f-shirt", value: "L" },
    ]);
    await user.click(
      within(details).getByRole("button", { name: "Allergies: Add" }),
    );
    // In the Profile's own pane, not over the page.
    const heading = screen.getByRole("heading", { name: "Allergies" });
    expect(spotOf(heading)).toBe("side");
    expect(screen.queryByRole("dialog")).toBeNull();
    const allergies = screen.getByRole("textbox", { name: "Allergies" });
    expect(document.activeElement).toBe(allergies);
    await user.type(allergies, "Peanuts");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(state.saveFields).toHaveBeenLastCalledWith([
      { field_id: "f-allergy", value: "Peanuts" },
    ]);
  });

  it("says who sees a yes-or-no too, and offers Not set only to take a pick away", async () => {
    const user = userEvent.setup();
    state.fields = [
      { ...FIELDS[0], value: null },
      {
        ...FIELDS[0],
        field_id: "f-car",
        label: "Has a car",
        type: "boolean",
        visibility: "exec",
        choices: null,
        value: "true",
      },
    ];
    open();
    const details = screen.getByRole("list", { name: "About you" });
    expect(
      within(details).getByRole("switch", { name: "Has a car" }),
    ).toBeTruthy();
    expect(
      within(details).getByRole("button", { name: "Officers see this" }),
    ).toBeTruthy();
    await user.click(
      within(details).getByRole("button", { name: "T-shirt size, Add" }),
    );
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual(["S", "M", "L"]);
  });

  it.each(WAYS_BACK)(
    "%s goes from one's form to your Profile, and keeps what was typed",
    async (_way, leave) => {
      const user = userEvent.setup();
      state.fields = FIELDS;
      state.nickname = { shown: true, value: null };
      open();
      for (const [row, label] of [
        ["Allergies: Add", "Allergies"],
        ["Nickname: Add", "Nickname"],
      ] as const) {
        await user.click(screen.getByRole("button", { name: row }));
        await user.type(screen.getByRole("textbox", { name: label }), "Mint");
        await leave();
        await yourPage();
        expect(shown().address).toBe("/profile");
        await user.click(screen.getByRole("button", { name: row }));
        expect(screen.getByText("Draft restored")).toBeTruthy();
        expect(screen.getByRole("textbox", { name: label })).toHaveValue(
          "Mint",
        );
        await user.click(screen.getByRole("button", { name: "Discard" }));
        expect(screen.getByRole("textbox", { name: label })).toHaveValue("");
        await leave();
        await yourPage();
      }
    },
  );

  it.each(WAYS_BACK)(
    "%s gives the focus back to what opened the form",
    async (_way, leave) => {
      const user = userEvent.setup();
      state.nickname = { shown: true, value: null };
      open();
      for (const name of ["Nickname: Add", "Major: Computer Science"]) {
        screen.getByRole("button", { name }).focus();
        await user.keyboard("{Enter}");
        await leave();
        await yourPage();
        expect(screen.getByRole("button", { name })).toHaveFocus();
      }
      // Edit profile itself is behind the gear, whose menu went with it.
      screen.getByRole("button", { name: "Profile settings" }).focus();
      await user.keyboard("{Enter}{Enter}");
      expect(shown().address).toBe("/profile?open=edit");
      await leave();
      await yourPage();
      expect(
        screen.getByRole("button", { name: "Profile settings" }),
      ).toHaveFocus();
    },
  );

  it("waits for its save, and its X asks before typed words go", async () => {
    const user = userEvent.setup();
    state.fields = FIELDS;
    let finish = () => {};
    state.saveFields.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    open();
    await user.click(screen.getByRole("button", { name: "Allergies: Add" }));
    await user.type(
      screen.getByRole("textbox", { name: "Allergies" }),
      "Peanuts",
    );
    await closeIt();
    const ask = screen.getByRole("dialog", { name: "Discard your changes?" });
    await user.click(within(ask).getByRole("button", { name: "Keep editing" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("heading", { name: "Allergies" })).toBeTruthy();
    finish();
    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Allergies" })).toBeNull(),
    );
  });

  it("says why the API refused a typed one under its field, and keeps it open", async () => {
    const user = userEvent.setup();
    state.fields = FIELDS;
    state.saveFields.mockRejectedValueOnce({
      statusCode: 400,
      message: "Keep it under 20 characters",
    });
    open();
    await user.click(screen.getByRole("button", { name: "Allergies: Add" }));
    await user.type(
      screen.getByRole("textbox", { name: "Allergies" }),
      "Peanuts",
    );
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Keep it under 20 characters")).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Allergies" })).toHaveValue(
      "Peanuts",
    );
  });

  it("sets your nickname from its row, while the chapter shows them (#8231)", async () => {
    const user = userEvent.setup();
    state.nickname = { shown: true, value: null };
    state.saveNickname.mockImplementation(async (value: string) => {
      state.nickname = { shown: true, value };
      return { problem: null, saved: true };
    });
    open();
    const details = screen.getByRole("list", { name: "About you" });
    await user.click(
      within(details).getByRole("button", { name: "Nickname: Add" }),
    );
    expect(spotOf(screen.getByRole("heading", { name: "Nickname" }))).toBe(
      "side",
    );
    await user.type(screen.getByRole("textbox", { name: "Nickname" }), "Mayk");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(state.saveNickname).toHaveBeenCalledWith("Mayk");
    await yourPage();
    // The row it was opened from, which says something else since.
    expect(
      screen.getByRole("button", { name: "Nickname: Mayk" }),
    ).toHaveFocus();
  });

  it("keeps the form open with the line a refused nickname gets", async () => {
    const user = userEvent.setup();
    state.nickname = { shown: true, value: "Mayk" };
    state.saveNickname.mockResolvedValue({ problem: "No links", saved: false });
    open();
    await user.click(screen.getByRole("button", { name: "Nickname: Mayk" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("No links")).toBeTruthy();
  });

  it("has no nickname row while the chapter shows none", () => {
    state.nickname = { shown: false, value: "Mayk" };
    open();
    expect(screen.queryByRole("button", { name: /^Nickname/ })).toBeNull();
  });

  it("draws nothing for a chapter with no fields", () => {
    open();
    expect(screen.queryByText("T-shirt size")).toBeNull();
  });
});
