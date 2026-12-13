import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import { ProfilePane } from "./profile-pane";

/**
 * Your own Profile (#6454, 3D5; R9bBeside, R9bStatus, R9bEdit, R9bLeave,
 * R9bDraft, R9bPhones): status under your name, Edit profile behind "...",
 * a missing fact reads Add, Save sends only what changed, Cancel with a
 * change asks first and names it, and leaving keeps the draft.
 */

const state = vi.hoisted(() => ({
  me: undefined as Record<string, unknown> | undefined,
  member: undefined as Record<string, unknown> | undefined,
  save: vi.fn(),
  settings: vi.fn(),
  settingsData: { status: "online" } as Record<string, unknown>,
  requestPhotoUrl: vi.fn(),
  confirmPhoto: vi.fn(),
  removePhoto: vi.fn(),
  put: vi.fn(),
  downscale: vi.fn(),
}));

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => pointWords.current,
  pointWordsOf: () => pointWords.current,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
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
  useUpdateUser: () => ({ mutateAsync: state.save, isPending: false }),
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
}));
// Give a role's dialog is the Directory's (`@repo/hooks/member-page`), which
// reads the write where it lives.
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useGiveRole: () => ({ mutate: vi.fn(), isPending: false }),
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
    ...fake,
  } as never;
}

function open(overrides: Record<string, unknown> = {}) {
  return render(<ProfilePane dir={dir(overrides)} onClose={vi.fn()} />);
}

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
  dropAllKeptDrafts();
});
afterEach(cleanup);

describe("your page", () => {
  it("draws your name, class, status, bio, roles cut at three and your facts", () => {
    open();
    expect(screen.getByRole("heading", { name: "Maya Kim" })).toBeTruthy();
    expect(screen.getAllByText("Fall 2025").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Status: Online" })).toBeTruthy();
    expect(screen.getByText("Sophomore from Rochester.")).toBeTruthy();
    expect(screen.getByText("Role rec")).toBeTruthy();
    expect(screen.queryByText("Role b")).toBeNull();
    expect(screen.getByRole("button", { name: "2 more" })).toBeTruthy();
    // The class alone: the typed number is not shown since #6529.
    expect(screen.queryByText(/number 4/)).toBeNull();
    expect(screen.getByText("Computer Science")).toBeTruthy();
    // A birthday nobody else sees says so.
    expect(screen.getByText("· Only you")).toBeTruthy();
    expect(screen.getByText("(518) 555-0117")).toBeTruthy();
  });

  it("has no Edit button on the page: Edit, status and photo are behind ...", async () => {
    const user = userEvent.setup();
    open();
    expect(screen.queryByRole("button", { name: "Edit profile" })).toBeNull();
    await user.click(screen.getByRole("button", { name: /More/ }));
    const menu = screen.getByRole("menu");
    expect(within(menu).getByText("Edit profile")).toBeTruthy();
    expect(within(menu).getByText("Set a status")).toBeTruthy();
    expect(within(menu).getByText("Change photo")).toBeTruthy();
  });

  it("a new member's missing facts read Add, with no zeros", async () => {
    const user = userEvent.setup();
    state.me = {
      id: MAYA.id,
      display_name: "Dylan Frost",
      first_name: "Dylan",
      last_name: "Frost",
    };
    open();
    const adds = screen.getAllByRole("button", { name: "Add" });
    // Graduating, Major, Birthday, Phone.
    expect(adds).toHaveLength(4);
    expect(screen.queryByText("0")).toBeNull();
    await user.click(adds[1]!);
    expect(screen.getByRole("heading", { name: "Edit profile" })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText("Major"));
  });

  it("the status under your name sets one of the four", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: "Status: Online" }));
    await user.click(screen.getByRole("menuitemcheckbox", { name: /Idle/ }));
    expect(state.settings).toHaveBeenCalledWith(
      { status: "idle", status_expires_at: null },
      expect.anything(),
    );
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
    const chip = screen.getByRole("button", { name: /^Status: At practice, Until / });
    expect(chip).toHaveTextContent(/At practice· Until /);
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
});

describe("your photo", () => {
  async function photoMenu() {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("button", { name: /More/ }));
    await user.click(screen.getByRole("menuitem", { name: "Change photo" }));
    return user;
  }

  it("with a photo, Change photo opens Upload and Remove, and Remove removes it", async () => {
    state.me = { ...MAYA, avatar_url: "https://storage.test/me.jpg" };
    const user = await photoMenu();
    const items = screen
      .getAllByRole("menuitem")
      .map((item) => item.textContent);
    expect(items).toContain("Upload a photo");
    expect(items).toContain("Remove photo");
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
    await user.click(screen.getByRole("button", { name: /More/ }));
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

  it("refuses a cleared first name on the field", async () => {
    const { user } = await edit();
    await user.clear(screen.getByLabelText("First name"));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(state.save).not.toHaveBeenCalled();
    expect(screen.getByText("Your name can't be empty.")).toBeTruthy();
  });

  it("Cancel with a change asks first, naming it; Keep editing keeps it", async () => {
    const { user } = await edit();
    await user.type(screen.getByLabelText("Major"), " and Economics");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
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
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.queryByRole("heading", { name: "Edit profile" })).toBeNull();
  });

  it("Cancel with nothing changed just leaves", async () => {
    const { user } = await edit();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Edit profile" })).toBeNull();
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
    await user.click(screen.getByRole("button", { name: "Birthday March" }));
    await user.click(screen.getByRole("option", { name: "No birthday" }));
    expect((screen.getByLabelText("Day") as HTMLInputElement).value).toBe("");
    expect(
      (screen.getByLabelText("Year, optional") as HTMLInputElement).value,
    ).toBe("");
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

  it("Add role shows only for someone who may give roles", async () => {
    await edit();
    expect(screen.queryByRole("button", { name: "Add role" })).toBeNull();
    cleanup();
    const user = userEvent.setup();
    open({
      can: { invite: false, giveRole: true, seesPhoneReach: false },
      givableRoles: [{ id: "x", name: "Social" }],
    });
    expect(screen.getByRole("button", { name: "Add role" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /More/ }));
    await user.click(screen.getByRole("menuitem", { name: "Edit profile" }));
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
