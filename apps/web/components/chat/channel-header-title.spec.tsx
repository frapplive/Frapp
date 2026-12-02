import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ChannelHeaderTitle } from "./channel-header-title";

describe("ChannelHeaderTitle", () => {
  it("draws the name as the heading and the description after it", () => {
    render(
      <ChannelHeaderTitle
        channel={{ name: "alumni", type: "PRIVATE" }}
        name="alumni"
        description="Alumni and actives keeping in touch."
      />,
    );
    expect(
      screen.getByRole("heading", { level: 2, name: "alumni" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Alumni and actives keeping in touch."),
    ).toBeInTheDocument();
  });

  it("draws the title in the open row's type, never larger (#3824)", () => {
    render(
      <ChannelHeaderTitle
        channel={{ name: "general", type: "PUBLIC" }}
        name="general"
        description={null}
      />,
    );
    const heading = screen.getByRole("heading", { level: 2, name: "general" });
    expect(heading).toHaveClass("text-label");
    expect(heading.className).not.toMatch(
      /\bfont-(bold|extrabold|black)\b|\btext-(base|lg|xl|[2-9]xl|title|heading|display)\b/,
    );
  });

  it("draws no dot without a description", () => {
    const { container } = render(
      <ChannelHeaderTitle
        channel={{ name: "dm-a-b", type: "DM" }}
        name="Jordan Reyes"
        description={null}
      />,
    );
    expect(container).not.toHaveTextContent("•");
  });

  // An icon mark (the lock, DM, audit) has no text baseline, so a baseline row
  // reads the icon's bottom edge: the description drops ~4px below the name,
  // and inside the heading the name would sit off the icon's middle. jsdom has
  // no layout, so the guard is the alignment class on both flex rows, for each
  // kind of mark, the typed `#` included.
  it.each([
    ["a private channel", { name: "alumni", type: "PRIVATE" }, "alumni"],
    ["a role-gated channel", { name: "exec", type: "ROLE_GATED" }, "exec"],
    ["a public channel", { name: "general", type: "PUBLIC" }, "general"],
    ["a DM", { name: "dm-a-b", type: "DM" }, "Jordan Reyes"],
    [
      "the audit channel",
      { name: "chapter-audit", type: "PUBLIC" },
      "chapter-audit",
    ],
  ] as const)(
    "centers %s rather than aligning baselines",
    (_, channel, name) => {
      const { container } = render(
        <ChannelHeaderTitle
          channel={channel}
          name={name}
          description="A description."
        />,
      );
      const row = container.querySelector(
        '[data-slot="channel-header-title"]',
      )!;
      const heading = screen.getByRole("heading", { level: 2 });
      for (const flexRow of [row, heading]) {
        expect(flexRow).toHaveClass("items-center");
        expect(flexRow).not.toHaveClass("items-baseline");
      }
    },
  );

  // A narrow header read "A... • Notification channel used for..." while both
  // shrank alike (Paul, 2026-11-24). jsdom has no layout, so the guard is the
  // description box: it takes only what the name leaves (`basis-0`), and the
  // dot rides inside it so the two go together.
  it("gives the name the room and the description only what is left", () => {
    render(
      <ChannelHeaderTitle
        channel={{ name: "announcements", type: "PRIVATE" }}
        name="Announcements Bro"
        description="Notification channel used for every announcement"
      />,
    );
    const description = screen
      .getByText("Notification channel used for every announcement")
      .closest("p")!;
    expect(description).toHaveClass("basis-0", "flex-1", "min-w-0");
    expect(description).toHaveTextContent("•");
    expect(screen.getByRole("heading", { level: 2 })).not.toHaveClass("flex-1");
  });

  it("links the name to the channel's settings when given settingsHref (#6031)", () => {
    render(
      <ChannelHeaderTitle
        channel={{ name: "general", type: "PUBLIC" }}
        name="general"
        description={null}
        settingsHref="/settings?tab=chat&page=chat-admin&channel=c1"
      />,
    );
    const heading = screen.getByRole("heading", { level: 2, name: "general" });
    const link = screen.getByRole("link", { name: "general" });
    expect(heading).toContainElement(link);
    expect(link).toHaveAttribute(
      "href",
      "/settings?tab=chat&page=chat-admin&channel=c1",
    );
  });

  it("leaves the name plain text without settingsHref", () => {
    render(
      <ChannelHeaderTitle
        channel={{ name: "general", type: "PUBLIC" }}
        name="general"
        description={null}
      />,
    );
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});
