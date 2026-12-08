"use client";

import { useState } from "react";
import { nothingMatchesLine } from "@repo/validation";
import { Face } from "../ui/face";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { SectionHeader } from "../ui/section-header";
import { ViewSwitch } from "../ui/segments";
import { EmptyLine } from "../ui/states";
import { GALLERY_DEFAULT_SECTIONS } from "./gallery-defaults";
import { GALLERY_FIELD_SECTIONS } from "./gallery-fields";
import { PEOPLE } from "./gallery-kit";
import { GALLERY_SECTIONS } from "./gallery-sections";
import { Sheet, SHEET_SCREENS } from "./sheet/sheet";
import { Group, Row } from "../ui/row";

/**
 * The new Frapp's component gallery (cutover Stage 1.2, #6445): every web
 * component of the new tree in every state it has, in the window it will be
 * used in. Served at `/gallery` to an account previewing the new app, and to
 * nobody else (`spec/ui/cutover.md`).
 *
 * Two widths, by the header's own view switch: the pane at the window's full
 * room (1440 is the boards' window), and the pane at 576 with a conversation
 * beside it, the narrowest every screen must work at. The header is itself
 * the first sample: its search finds a component by name.
 */
const SECTIONS = [
  ...GALLERY_SECTIONS.slice(0, 10),
  ...GALLERY_FIELD_SECTIONS,
  ...GALLERY_SECTIONS.slice(10),
  ...GALLERY_DEFAULT_SECTIONS,
  {
    // Stage 3H's batch sheet (#7423): the screens no board draws, each
    // opened whole at `?sheet=<screen>`.
    name: "3H sheet",
    body: (
      <Group>
        {SHEET_SCREENS.map((item) => (
          <Row key={item.key} title={item.title} href={`/gallery?sheet=${item.key}`} />
        ))}
      </Group>
    ),
  },
];

type Width = "full" | "beside";

export function Gallery({ sheet }: { sheet?: string }) {
  if (sheet !== undefined) return <Sheet screen={sheet} />;
  return <Components />;
}

function Components() {
  const [width, setWidth] = useState<Width>("full");
  const [query, setQuery] = useState("");
  const wanted = query.trim().toLowerCase();
  const shown = wanted
    ? SECTIONS.filter((section) => section.name.toLowerCase().includes(wanted))
    : SECTIONS;
  return (
    <>
      <Pane width={width === "beside" ? "narrow" : "fill"} aria-label="Gallery">
        <PaneHeader
          title="Gallery"
          views={
            <ViewSwitch
              label="Gallery width"
              value={width}
              onChange={setWidth}
              views={[
                { value: "full", label: "Full" },
                { value: "beside", label: "Beside chat" },
              ]}
            />
          }
          search={{
            value: query,
            onChange: setQuery,
            placeholder: `Search ${SECTIONS.length} sections`,
          }}
        />
        <PaneBody>
          {shown.length === 0 ? (
            <EmptyLine>{nothingMatchesLine(query)}</EmptyLine>
          ) : null}
          {shown.map((section) => (
            <section
              key={section.name}
              aria-label={section.name}
              className="fr:flex fr:flex-col fr:gap-3"
            >
              <SectionHeader title={section.name} />
              {section.body}
            </section>
          ))}
        </PaneBody>
      </Pane>
      {width === "beside" ? <Conversation /> : null}
    </>
  );
}

/**
 * A conversation standing beside the gallery, so the narrow pane is seen the
 * way it is used. Stage 2 builds the real one; this only fills its place.
 */
function Conversation() {
  const lines = [
    "can i get excused sunday. family thing",
    "ask on the event and i'll approve it",
    "logged my hours from tuesday",
    "most of the task list is overdue. can we move the dates",
  ];
  return (
    <Pane aria-label="A conversation, for scale">
      <PaneHeader compact title="# cabinet" />
      <PaneBody>
        {lines.map((line, index) => {
          const person = PEOPLE[index % PEOPLE.length] ?? PEOPLE[0];
          return (
            <div key={line} className="fr:flex fr:items-start fr:gap-3">
              <Face name={person.name} size="medium" tint={person.tint} />
              <div className="fr:min-w-0">
                <div className="fr:text-label fr:font-semibold">{person.name}</div>
                <div className="fr:text-body">{line}</div>
              </div>
            </div>
          );
        })}
      </PaneBody>
    </Pane>
  );
}
