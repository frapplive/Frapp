"use client";

import { FileText, FolderPlus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "../../ui/button";
import { Face } from "../../ui/face";
import { Field, TextField } from "../../ui/field";
import { PageTitle } from "./page-title";
import { Pane, PaneBody } from "../../ui/pane";
import { PaneHeader } from "../../ui/pane-header";
import { Picker } from "../../ui/picker";
import { Group, Row } from "../../ui/row";
import { LinkButton, SectionHeader } from "../../ui/section-header";
import { Choice } from "../../ui/segments";
import { StatusSymbol } from "../../ui/status-symbol";

/**
 * Backwork's bulk upload (proposed, #7423), opened from Resources' Backwork
 * view. The files dropped or chosen are one list, each with its state as a
 * symbol (the word on hover); the one being described opens beside it with
 * its details, the way Google Drive and Dropbox keep the upload list beside
 * the file in hand. Save and next moves down the list; Publish waits until
 * every document is described and its pages checked, and says so.
 *
 * Boxing names out of a student copy keeps today's behaviour and is drawn
 * by the step that builds this; it is not on the sheet.
 */
const FILES = [
  { name: "CHEM 101 exam 2.pdf", meta: "Chemistry 101 · Exam 2 · Fall 2025", state: "done" },
  { name: "CHEM 101 exam 3.pdf", meta: "Needs its details", state: "waiting", current: true },
  { name: "MATH 221 quiz 4 key.pdf", meta: "Needs its details", state: "waiting" },
  { name: "ECON 202 final.pdf", meta: "Uploading", state: "waiting" },
  { name: "Lab report template with an unusually long file name from a scanner.pdf", meta: "Couldn't upload. Try it again.", state: "absent" },
] as const;

const SEMESTERS = [
  { value: "fall", label: "Fall" },
  { value: "spring", label: "Spring" },
  { value: "summer", label: "Summer" },
] as const;
const KINDS = [
  { value: "exam", label: "Exam" },
  { value: "quiz", label: "Quiz" },
  { value: "homework", label: "Homework" },
  { value: "lab", label: "Lab" },
] as const;
const COPIES = [
  { value: "blank", label: "Blank" },
  { value: "student", label: "Student copy" },
  { value: "key", label: "Answer key" },
] as const;

export function BackworkUploadSheet() {
  const [semester, setSemester] = useState<string>("fall");
  const [kind, setKind] = useState<string>("exam");
  const [copy, setCopy] = useState<string>("student");
  return (
    <>
      <Pane>
        <PaneHeader
          title="Upload backwork"
          back={{ to: "Backwork", onBack: () => {} }}
          action={
            <Button variant="main" unmet="Describe every document first">
              Publish 5 documents
            </Button>
          }
        />
        <PaneBody>
          <PageTitle title="Upload backwork" />
          <section className="fr:flex fr:flex-col fr:gap-2">
            <SectionHeader
              title="Files"
              count="5 · 1 ready"
              action={<LinkButton>Add files</LinkButton>}
            />
            <Group>
              {FILES.map((file) => (
                <Row
                  key={file.name}
                  lead={
                    <Face name={file.name} shape="thing" size="medium">
                      <FileText aria-hidden="true" className="fr:size-icon-small" />
                    </Face>
                  }
                  title={file.name}
                  meta={file.meta}
                  current={"current" in file}
                  onOpen={() => {}}
                  trailing={<StatusSymbol status={file.state} word={file.meta === "Uploading" ? "Uploading" : undefined} />}
                />
              ))}
            </Group>
          </section>
        </PaneBody>
      </Pane>
      <Pane width="side" aria-label="CHEM 101 exam 3.pdf">
        <PaneHeader
          compact
          title="CHEM 101 exam 3.pdf"
          more={[
            { label: "Check pages", icon: <FolderPlus aria-hidden="true" />, onSelect: () => {} },
            "separator",
            { label: "Remove from upload", icon: <Trash2 aria-hidden="true" />, onSelect: () => {}, danger: true },
          ]}
          onClose={() => {}}
        />
        <PaneBody>
          <div className="fr:grid fr:grid-cols-2 fr:gap-3">
            <Field label="Department">
              <TextField size="base" defaultValue="CHEM" />
            </Field>
            <Field label="Course number">
              <TextField size="base" defaultValue="101" />
            </Field>
          </div>
          <Field label="Professor">
            <TextField size="base" defaultValue="Dr. Alvarez" />
          </Field>
          <Group>
            <Row title="Semester" trailing={<Picker label="Semester" value={semester} onChange={setSemester} options={SEMESTERS} />} />
            <Row title="Year" trailing={<span className="fr:text-label fr:text-text-muted">2025</span>} />
            <Row title="Kind" trailing={<Picker label="Kind" value={kind} onChange={setKind} options={KINDS} />} />
            <Row title="Number" trailing={<span className="fr:text-label fr:text-text-muted">3</span>} />
          </Group>
          <Choice label="Copy" options={COPIES} value={copy} onChange={setCopy} />
          <div className="fr:flex fr:justify-end fr:gap-2">
            <Button size="small">Skip</Button>
            <Button size="small" variant="main">Save and next</Button>
          </div>
        </PaneBody>
      </Pane>
    </>
  );
}
