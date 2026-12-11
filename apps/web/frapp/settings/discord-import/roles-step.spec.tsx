import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { RoleChoice } from "@repo/hooks/discord-import/role-matching";
import { RoleMappingStep, type RoleStepLock } from "./roles-step";

const frappRoles = [
  { id: "role-secretary", name: "Secretary", system_key: "SECRETARY" },
];

type Props = Parameters<typeof RoleMappingStep>[0];

function renderStep(props: Partial<Props> & Pick<Props, "roles" | "choices">) {
  return render(
    <RoleMappingStep
      matches={{}}
      privateReads={new Map()}
      frappRoles={frappRoles}
      issues={[]}
      lock={null}
      onChange={() => {}}
      {...props}
    />,
  );
}

/** A pile's fold button, by its title. */
const pile = (title: string) => screen.getByRole("button", { name: title });

/** A role's picker pill: "Gym becomes, New role". */
const becomes = (name: string) =>
  screen.queryByRole("button", { name: new RegExp(`^${name} becomes, `) });

function openPiles() {
  for (const title of [
    "Open private channels",
    "Match your roles",
    "Open no private channel",
  ]) {
    const button = screen.queryByRole("button", { name: title });
    if (button?.getAttribute("aria-expanded") === "false")
      fireEvent.click(button);
  }
}

describe("RoleMappingStep in the new look: Discord roles become Frapp roles (#2818)", () => {
  it("says that nobody is put into a role, and marks a guess as one", () => {
    renderStep({
      roles: [{ roleId: "r1", roleName: "Recording Secretary" }],
      choices: { r1: { action: "existing", roleId: "role-secretary" } },
      matches: { r1: "close" },
      privateReads: new Map([["r1", 2]]),
    });
    expect(screen.getByText(/Nobody is added to a role/)).toBeInTheDocument();
    openPiles();
    expect(
      screen.getByText("Close match · Could read 2 private channels"),
    ).toBeInTheDocument();
    expect(becomes("Recording Secretary")).toHaveTextContent("Secretary");
  });

  it("asks for the new role's name, and reports what blocks it in place", () => {
    const onChange = vi.fn();
    renderStep({
      roles: [{ roleId: "r1", roleName: "Rush Chair" }],
      choices: { r1: { action: "new", name: "" } },
      issues: [{ roleId: "r1", message: "Name the new role for Rush Chair." }],
      onChange,
    });
    // The name is a problem, so its pile and its name box open by themselves.
    const box = screen.getByLabelText("New role name for Rush Chair");
    expect(box).toHaveAttribute("aria-invalid", "true");
    expect(box).toHaveAccessibleDescription(
      "Name the new role for Rush Chair.",
    );
    fireEvent.change(box, { target: { value: "Rush" } });
    expect(onChange).toHaveBeenCalledWith("r1", {
      action: "new",
      name: "Rush",
    });
  });

  it("says a reserved or too-long name on its row, and shows the new name", () => {
    renderStep({
      roles: [
        { roleId: "r1", roleName: "here" },
        { roleId: "r2", roleName: "Chair" },
      ],
      choices: {
        r1: { action: "new", name: "@here" },
        r2: { action: "new", name: "Rush and Recruitment Chair" },
      },
      issues: [
        {
          roleId: "r1",
          message:
            "@here is the members online. Give the new role for here another name.",
        },
        {
          roleId: "r2",
          message:
            "The new role for Chair needs a shorter name (at most 20 characters).",
        },
      ],
    });
    expect(
      screen.getByLabelText("New role name for here"),
    ).toHaveAccessibleDescription(/Give the new role for here another name/);
    expect(screen.getByText(/needs a shorter name/)).toBeInTheDocument();
    expect(
      screen.getByText(
        "as Rush and Recruitment Chair · Could read no private channel",
      ),
    ).toBeInTheDocument();
  });

  it("opens the name box on the pencil, only for a new role", () => {
    renderStep({
      roles: [
        { roleId: "r1", roleName: "Gym" },
        { roleId: "r2", roleName: "Muted" },
      ],
      choices: { r1: { action: "new", name: "Gym" }, r2: { action: "ignore" } },
    });
    openPiles();
    expect(screen.queryByLabelText("New role name for Gym")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Rename the new role for Muted" }),
    ).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Rename the new role for Gym" }),
    );
    expect(screen.getByLabelText("New role name for Gym")).toHaveValue("Gym");
  });

  it("picks Skip, New role or one of your roles from the row's picker", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderStep({
      roles: [{ roleId: "r1", roleName: "Gym" }],
      choices: { r1: { action: "ignore" } },
      onChange,
    });
    openPiles();
    await user.click(becomes("Gym")!);
    await user.click(screen.getByRole("option", { name: "Secretary" }));
    expect(onChange).toHaveBeenLastCalledWith("r1", {
      action: "existing",
      roleId: "role-secretary",
    });
    await user.click(becomes("Gym")!);
    await user.click(screen.getByRole("option", { name: "New role" }));
    expect(onChange).toHaveBeenLastCalledWith("r1", {
      action: "new",
      name: "Gym",
    });
  });

  it("sorts roles into piles by what they do, opening only the ones that open channels", () => {
    renderStep({
      roles: [
        { roleId: "r1", roleName: "Gym" },
        { roleId: "r2", roleName: "Cabinet" },
        { roleId: "r3", roleName: "Recording Secretary" },
        { roleId: "r4", roleName: "Mod Assist" },
      ],
      choices: {
        r1: { action: "new", name: "Gym" },
        r2: { action: "new", name: "Cabinet" },
        r3: { action: "existing", roleId: "role-secretary" },
        r4: { action: "new", name: "Mod Assist" },
      },
      matches: { r3: "close" },
      privateReads: new Map([
        ["r2", 14],
        ["r3", 8],
        ["r4", 31],
      ]),
    });
    // Most channels first, in the open pile; the others are folded.
    const open = screen.getByRole("list", { name: "Open private channels" });
    expect(
      within(open)
        .getAllByRole("button", { name: / becomes, / })
        .map((pill) => pill.getAttribute("aria-label")),
    ).toEqual(["Mod Assist becomes, New role", "Cabinet becomes, New role"]);
    expect(pile("Match your roles")).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("1 · 1 close match to check")).toBeInTheDocument();
    expect(becomes("Gym")).toBeNull();
    // The counts line.
    expect(screen.getByText(/matched/).textContent).toBe("1 matched");
    expect(screen.getByText(/new roles/).textContent).toBe("3 new roles");
  });

  it("keeps a role in its pile while it is changed", () => {
    renderStep({
      roles: [
        { roleId: "r1", roleName: "Treasurer" },
        { roleId: "r2", roleName: "Cabinet" },
      ],
      choices: {
        // Was matched to Treasurer; the admin has just set it to Skip.
        r1: { action: "ignore" },
        r2: { action: "new", name: "Cabinet" },
      },
      startingMatches: { r1: "same-name" },
      privateReads: new Map([["r2", 3]]),
    });
    fireEvent.click(pile("Match your roles"));
    const matched = screen.getByRole("list", { name: "Match your roles" });
    expect(
      within(matched).getByRole("button", { name: /^Treasurer becomes/ }),
    ).toHaveTextContent("Skip");
  });

  it("opens a pile on a problem and shows its row, past the limit too", () => {
    const many = Array.from({ length: 20 }, (_, index) => ({
      roleId: `r${index}`,
      roleName: `Role ${index}`,
    }));
    renderStep({
      roles: many,
      choices: Object.fromEntries(
        many.map((role) => [
          role.roleId,
          { action: "new", name: role.roleName } satisfies RoleChoice,
        ]),
      ),
      issues: [
        { roleId: "r19", message: "A role named Role 19 already exists." },
      ],
    });
    expect(pile("Open no private channel")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(becomes("Role 19")).toBeInTheDocument();
    expect(
      screen.getByText("A role named Role 19 already exists."),
    ).toBeInTheDocument();
    // The rest of the overflow stays folded.
    expect(becomes("Role 18")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show 4 more" }));
    expect(becomes("Role 18")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Show fewer" }),
    ).toBeInTheDocument();
  });

  it("acts on every ticked role at once, and on a whole pile", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderStep({
      roles: [
        { roleId: "r1", roleName: "Monkey Tree" },
        { roleId: "r2", roleName: "Stonk Trader" },
        { roleId: "r3", roleName: "Cabinet" },
        { roleId: "r4", roleName: "Muted" },
        { roleId: "r5", roleName: "Minecraft" },
      ],
      choices: {
        r1: { action: "new", name: "Monkey Tree" },
        r2: { action: "new", name: "Stonk Trader" },
        r3: { action: "new", name: "Cabinet" },
        r4: { action: "new", name: "Muted" },
        r5: { action: "new", name: "Minecraft" },
      },
      privateReads: new Map([
        ["r1", 1],
        ["r2", 1],
        ["r3", 14],
      ]),
      onChange,
    });
    fireEvent.click(screen.getByLabelText("Select Monkey Tree"));
    fireEvent.click(screen.getByLabelText("Select Stonk Trader"));
    const bar = screen.getByRole("region", { name: "Selected roles" });
    expect(bar).toHaveTextContent("2 selected");
    fireEvent.click(within(bar).getByRole("button", { name: "Skip" }));
    expect(onChange.mock.calls).toEqual([
      ["r1", { action: "ignore" }],
      ["r2", { action: "ignore" }],
    ]);
    // The selection clears, so the bar goes.
    expect(screen.queryByRole("region", { name: "Selected roles" })).toBeNull();

    onChange.mockClear();
    fireEvent.click(screen.getByLabelText("Select Cabinet"));
    await user.click(
      within(screen.getByRole("region", { name: "Selected roles" })).getByRole(
        "button",
        { name: /^Map the selected roles to/ },
      ),
    );
    await user.click(screen.getByRole("option", { name: "Secretary" }));
    expect(onChange.mock.calls).toEqual([
      ["r3", { action: "existing", roleId: "role-secretary" }],
    ]);

    onChange.mockClear();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Skip every role in Open no private channel",
      }),
    );
    expect(onChange.mock.calls).toEqual([
      ["r4", { action: "ignore" }],
      ["r5", { action: "ignore" }],
    ]);
    onChange.mockClear();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Create every role in Open private channels as a new role",
      }),
    );
    // A role already new keeps the name it was given.
    expect(onChange.mock.calls[0]).toEqual([
      "r3",
      { action: "new", name: "Cabinet" },
    ]);
  });

  it("says when the server has no roles to map", () => {
    renderStep({ roles: [], choices: {} });
    expect(
      screen.getByText(/Frapp found no roles to map in this server/),
    ).toBeInTheDocument();
  });

  it("locks every role on Skip, and says why, for a viewer who cannot manage roles", () => {
    renderStep({
      roles: [{ roleId: "r1", roleName: "Exec" }],
      choices: { r1: { action: "ignore" } },
      lock: { reason: "permission" },
    });
    openPiles();
    expect(becomes("Exec")).toBeDisabled();
    expect(screen.getByLabelText("Select Exec")).toBeDisabled();
    expect(
      screen.queryByRole("button", { name: /^Skip every role/ }),
    ).toBeNull();
    expect(
      screen.getByText(/needs permission to manage roles/),
    ).toBeInTheDocument();
  });

  it("holds every role on Skip when roles cannot be loaded, says why, and offers a retry", () => {
    const retry = vi.fn();
    const lock: RoleStepLock = { reason: "unavailable", retry };
    renderStep({
      roles: [{ roleId: "r1", roleName: "Exec" }],
      choices: { r1: { action: "ignore" } },
      frappRoles: [],
      lock,
    });
    openPiles();
    expect(becomes("Exec")).toBeDisabled();
    expect(
      screen.getByText(/could not load your chapter.s roles/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
