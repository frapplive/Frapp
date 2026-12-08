"use client";

import { MailPlus, Settings, UserPlus, X } from "lucide-react";
import { useState } from "react";
import { Button } from "../../ui/button";
import { Checkbox } from "../../ui/checkbox";
import { Face } from "../../ui/face";
import { Field, TextField } from "../../ui/field";
import { MoreMenu } from "../../ui/menu";
import { Pane, PaneBody } from "../../ui/pane";
import { PaneHeader } from "../../ui/pane-header";
import { Picker } from "../../ui/picker";
import { Group, Row } from "../../ui/row";
import { SectionHeader } from "../../ui/section-header";

/**
 * A council's side (proposed, #7423): the same shell as a chapter's, and
 * one page for its chapters. What needs the council's answer comes first
 * (Requests, each with Accept as its one action and Decline in its menu),
 * then the member chapters, then the invites still out. A delegate sees the
 * list and none of the actions. Slack's workspace members and Discord's
 * server settings lay out who is in the same way: who is waiting, who is
 * in, who was invited.
 */
const REQUESTS = [{ name: "Sigma Tau", meta: "Fraternity · Asked Monday" }];
const CHAPTERS = [
  { name: "Northfield", meta: "Fraternity · 47 members" },
  { name: "Alpha Kappa", meta: "Fraternity · 62 members" },
  { name: "Delta Rho", meta: "Fraternity · 38 members" },
  { name: "Theta Xi", meta: "Fraternity · Suspended" },
];
const INVITED = [{ name: "Omega Pi", meta: "Fraternity · Invited November 30" }];

function ChapterLead({ name }: { name: string }) {
  return <Face name={name} shape="thing" size="medium" />;
}

export function CouncilHomeSheet() {
  return (
    <Pane>
      <PaneHeader
        title="Chapters"
        meta="State University Interfraternity Council"
        action={<Button variant="main">Invite a chapter</Button>}
        more={[
          { label: "Invite delegates", icon: <UserPlus aria-hidden="true" />, onSelect: () => {} },
          { label: "Council settings", icon: <Settings aria-hidden="true" />, onSelect: () => {} },
        ]}
        onClose={() => {}}
      />
      <PaneBody>
        <section className="fr:flex fr:flex-col fr:gap-2">
          <SectionHeader title="Requests" count={REQUESTS.length} />
          <Group>
            {REQUESTS.map((chapter) => (
              <Row
                key={chapter.name}
                lead={<ChapterLead name={chapter.name} />}
                title={chapter.name}
                meta={chapter.meta}
                trailing={
                  <span className="fr:flex fr:items-center fr:gap-1">
                    <Button size="small">Accept</Button>
                    <MoreMenu
                      label={`More for ${chapter.name}`}
                      entries={[
                        { label: "Decline", icon: <X aria-hidden="true" />, onSelect: () => {}, danger: true },
                      ]}
                    />
                  </span>
                }
              />
            ))}
          </Group>
        </section>
        <section className="fr:flex fr:flex-col fr:gap-2">
          <SectionHeader title="Members" count={CHAPTERS.length} />
          <Group>
            {CHAPTERS.map((chapter) => (
              <Row
                key={chapter.name}
                lead={<ChapterLead name={chapter.name} />}
                title={chapter.name}
                meta={chapter.meta}
                onOpen={() => {}}
              />
            ))}
          </Group>
        </section>
        <section className="fr:flex fr:flex-col fr:gap-2">
          <SectionHeader title="Invited" count={INVITED.length} />
          <Group>
            {INVITED.map((chapter) => (
              <Row
                key={chapter.name}
                lead={<ChapterLead name={chapter.name} />}
                title={chapter.name}
                meta={chapter.meta}
                emphasis="read"
                trailing={
                  <MoreMenu
                    label={`More for ${chapter.name}`}
                    entries={[
                      { label: "Resend invite", icon: <MailPlus aria-hidden="true" />, onSelect: () => {} },
                      "separator",
                      { label: "Cancel invite", icon: <X aria-hidden="true" />, onSelect: () => {}, danger: true },
                    ]}
                  />
                }
              />
            ))}
          </Group>
        </section>
      </PaneBody>
    </Pane>
  );
}

const TYPES = [
  { value: "ifc", label: "Interfraternity Council" },
  { value: "panhellenic", label: "Panhellenic Council" },
  { value: "nphc", label: "National Pan-Hellenic Council" },
  { value: "mgc", label: "Multicultural Greek Council" },
] as const;
const TITLES = [
  { value: "president", label: "President" },
  { value: "vp", label: "Vice President" },
  { value: "other", label: "Something else" },
] as const;

/**
 * Start a council: one page, the way creating a Slack workspace or a
 * Discord server is one short form. The name follows the type until it is
 * typed over; the Terms box is the one thing Start waits on, so Start is
 * greyed with its reason until it is ticked.
 */
export function StartCouncilSheet() {
  const [type, setType] = useState<string>("ifc");
  const [title, setTitle] = useState<string>("president");
  const [terms, setTerms] = useState(false);
  // The name follows the type until it is typed over.
  const [typedName, setTypedName] = useState<string | null>(null);
  const shortName = { ifc: "IFC", panhellenic: "Panhellenic", nphc: "NPHC", mgc: "MGC" }[type] ?? "";
  const name = typedName ?? `State ${shortName}`;
  return (
    <Pane width="narrow" className="fr:mx-auto">
      <PaneHeader
        title="Start a council"
        onClose={() => {}}
        action={
          <Button variant="main" unmet={terms ? null : "Agree to the Terms first"}>
            Start council
          </Button>
        }
      />
      <PaneBody>
        <Field label="Name">
          <TextField value={name} onChange={(event) => setTypedName(event.target.value)} />
        </Field>
        <Group>
          <Row title="School" trailing={<span className="fr:text-label fr:text-text-muted">State University</span>} />
          <Row
            title="Type"
            trailing={<Picker label="Type" value={type} onChange={setType} options={TYPES} />}
          />
          <Row
            title="Your title"
            trailing={<Picker label="Your title" value={title} onChange={setTitle} options={TITLES} />}
          />
        </Group>
        <Checkbox checked={terms} onCheckedChange={setTerms}>
          I agree to the Terms for the council
        </Checkbox>
      </PaneBody>
    </Pane>
  );
}
