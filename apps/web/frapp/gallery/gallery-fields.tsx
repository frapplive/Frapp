"use client";

import { useState } from "react";
import { BulletBox } from "@repo/ui/web/bullet-box";
import { Button } from "@repo/ui/web/button";
import { DateField } from "@repo/ui/web/date-field";
import { DayAndTime } from "@repo/ui/web/day-and-time";
import { Dialog } from "@repo/ui/web/dialog";
import { Field, SearchField, TextArea, TextField } from "@repo/ui/web/field";
import { NumberField } from "@repo/ui/web/number-field";
import { TypeRow } from "@repo/ui/web/form-row";
import { FormTitle } from "@repo/ui/web/form-title";
import { typeRowStates } from "@repo/ui/states/form-row";
import { formTitleStates } from "@repo/ui/states/form-title";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { MultiPicker, Picker } from "@repo/ui/web/picker";
import { TimeField } from "@repo/ui/web/time-field";
import type { GallerySection } from "./gallery-sections";
import { Sample, Samples } from "./gallery-kit";

/**
 * The gallery's field set and pickers (#6445): text, area, search, the
 * bullet box (#7288), date and time, and the Picker. No native date, time or select anywhere.
 */
const ROLES = [
  "President",
  "Vice President",
  "Treasurer",
  "Recording Secretary",
  "Corresponding Secretary",
  "Recruitment Chair",
  "Stewardship Chair",
  "Scholarship and Academic Affairs Chair",
  "Philanthropy Chair",
  "Risk Management Chair",
  "Social Chair",
  "Historian",
].map((label) => ({ value: label, label }));

function Fields() {
  const [name, setName] = useState("Maya Kim");
  const [phone, setPhone] = useState("");
  const [phoneLeft, setPhoneLeft] = useState(false);
  const [bio, setBio] = useState(
    "Sophomore from Rochester. I play intramural soccer and help run the recruitment dinners.",
  );
  const [points, setPoints] = useState(
    "Formal moves to Saturday, February 20.\nKitchen crews go from two people to three in the spring.",
  );
  const [query, setQuery] = useState("");
  const [days, setDays] = useState("7");
  const [typed, setTyped] = useState("de");
  // The error waits for blur: nothing is said while it is being typed.
  const phoneError =
    phoneLeft && phone.replace(/\D/g, "").length !== 10
      ? "Enter the ten digits of a phone number."
      : undefined;
  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      <div className="fr:grid fr:grid-cols-2 fr:gap-5">
        <Sample stack label="Field with a TextField: filled">
          <Field label="Name">
            <TextField
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
        </Sample>
        <Sample
          stack
          label="its error shows when you leave it, not while you type"
        >
          <Field label="Phone" error={phoneError}>
            <TextField
              value={phone}
              placeholder="(518) 555-0117"
              inputMode="tel"
              onChange={(event) => setPhone(event.target.value)}
              onFocus={() => setPhoneLeft(false)}
              onBlur={() => setPhoneLeft(true)}
            />
          </Field>
        </Sample>
        <Sample stack label="base, as in a dialog">
          <Field label="Folder name">
            <TextField size="base" defaultValue="Minutes" />
          </Field>
        </Sample>
        <Sample stack label="disabled">
          <Field label="School">
            <TextField disabled defaultValue="State University" />
          </Field>
        </Sample>
      </div>
      <Samples>
        {Object.entries(formTitleStates).map(([name, state]) => (
          <Sample key={name} stack label={`FormTitle: ${name}`}>
            <FormTitle {...state} onChange={() => undefined} />
          </Sample>
        ))}
        <Sample stack label="TypeRow: typed where it stands">
          <Group>
            {Object.entries(typeRowStates).map(([name, state]) => (
              <TypeRow key={name} {...state} onChange={() => undefined} />
            ))}
          </Group>
        </Sample>
      </Samples>
      <Sample stack label="TextArea">
        <Field label="Bio">
          <TextArea
            value={bio}
            onChange={(event) => setBio(event.target.value)}
          />
        </Field>
      </Sample>
      <Sample
        stack
        label="BulletBox: Enter splits a line, Backspace at its start joins it up"
      >
        <BulletBox label="In short" value={points} onChange={setPoints} />
      </Sample>
      <Sample
        stack
        label="NumberField: in a row, with its unit; arrow keys step it"
      >
        <Group>
          <Row
            title="Needs follow-up after"
            meta="Days without a logged contact"
            trailing={
              <NumberField
                label="Needs follow-up after"
                unit="days"
                min={1}
                max={60}
                value={days}
                onChange={setDays}
              />
            }
          />
        </Group>
      </Sample>
      <div className="fr:grid fr:grid-cols-2 fr:gap-5">
        <Sample stack label="SearchField: empty">
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder="Search 47 actives"
          />
        </Sample>
        <Sample stack label="with text: the X, or Escape, clears it">
          <SearchField
            value={typed}
            onChange={setTyped}
            placeholder="Search 47 actives"
          />
        </Sample>
      </div>
    </div>
  );
}

function Pickers() {
  const [sort, setSort] = useState<"name" | "new" | "class">("name");
  const [role, setRole] = useState<string | null>(null);
  const [voters, setVoters] = useState<readonly string[]>(["Actives"]);
  const [day, setDay] = useState<string | null>("2026-12-12");
  const [due, setDue] = useState<string | null>(null);
  const [start, setStart] = useState<string | null>("18:30");
  const [time, setTime] = useState<string | null>(null);
  const [endDay, setEndDay] = useState<string | null>("2026-12-11");
  const [endTime, setEndTime] = useState<string | null>("17:00");
  const [excuse, setExcuse] = useState(false);
  const [reason, setReason] = useState("");
  const [reminding, setReminding] = useState(false);
  const [remindAt, setRemindAt] = useState<string | null>("09:00");
  return (
    <Samples>
      <Sample label="Picker: a few options, a check on the current one">
        <Picker
          label="Sort"
          value={sort}
          onChange={setSort}
          options={[
            { value: "name", label: "Sorted by name" },
            { value: "new", label: "Newest first" },
            { value: "class", label: "By class" },
          ]}
        />
      </Sample>
      <Sample label="Picker: nothing picked, and a search line past 8 options">
        <Picker
          label="Role"
          value={role}
          onChange={setRole}
          options={ROLES}
          placeholder="Add a role"
        />
      </Sample>
      <Sample label="MultiPicker: several, each with its figure; the last one stays">
        <MultiPicker
          label="Who votes"
          shown={voters.length === 1 ? voters[0]! : `${voters.length} roles`}
          picked={(value) => voters.includes(value)}
          onToggle={(value) =>
            setVoters(
              voters.includes(value)
                ? voters.filter((voter) => voter !== value)
                : [...voters, value],
            )
          }
          options={[
            { label: "Actives", people: 47 },
            { label: "New Members", people: 12 },
          ].map(({ label, people }) => ({
            value: label,
            label,
            count: people,
            spoken: `${label}, ${people} people`,
            held:
              voters.length === 1 && voters[0] === label
                ? "One role has to vote"
                : undefined,
          }))}
        />
      </Sample>
      <Sample label="Picker, chip and disabled">
        <Picker
          label="Ends"
          size="chip"
          value="never"
          onChange={() => {}}
          options={[{ value: "never", label: "Never" }]}
        />
        <Picker
          label="Repeats"
          disabled
          value="none"
          onChange={() => {}}
          options={[{ value: "none", label: "Does not repeat" }]}
        />
      </Sample>
      <Sample label="DateField: a date written out, and none yet">
        <DateField label="When" value={day} onChange={setDay} />
        <DateField
          label="Due"
          value={due}
          onChange={setDue}
          placeholder="Add a date"
        />
      </Sample>
      <Sample
        stack
        label="DateField and TimeField in a Field: its label names them, its error marks them"
      >
        <Field label="Ends" error="Pick a date after the start">
          <DateField value={endDay} onChange={setEndDay} />
        </Field>
        <Field label="Ends at" error="Pick a time after the start">
          <TimeField value={endTime} onChange={setEndTime} />
        </Field>
      </Sample>
      <Sample
        stack
        label="DayAndTime: one moment, its day always whole, what is wrong under its time"
      >
        <DayAndTime
          labels={{ date: "Date", time: "Time" }}
          date={endDay ?? ""}
          time={endTime ?? ""}
          days={{ first: "2026-12-01", last: "2027-12-31" }}
          onDate={setEndDay}
          onTime={setEndTime}
          problem="Pick a time in the future."
        />
      </Sample>
      <Sample label="TimeField: type any time, such as 6:48 pm">
        <TimeField label="Starts" value={start} onChange={setStart} />
        <TimeField
          label="Due time"
          value={time}
          onChange={setTime}
          placeholder="Add a time"
        />
      </Sample>
      <Sample label="A picker in a dialog: its list opens over the dialog and scrolls">
        <Button
          label="Remind me"
          size="small"
          onClick={() => setReminding(true)}
        />
        <Dialog
          open={reminding}
          onOpenChange={setReminding}
          title="Remind me"
          actions={
            <Button
              label="Set"
              size="small"
              variant="main"
              onClick={() => setReminding(false)}
            />
          }
        >
          <TimeField label="Time" value={remindAt} onChange={setRemindAt} />
        </Dialog>
      </Sample>
      <Sample label="in a dialog: Send is greyed until there is a reason">
        <Button
          label="Ask to be excused"
          size="small"
          onClick={() => setExcuse(true)}
        />
        <Dialog
          open={excuse}
          onOpenChange={setExcuse}
          title="Ask to be excused"
          line="Chapter · Sunday, December 13, 6:45 PM"
          actions={
            <>
              <Button
                label="Cancel"
                size="small"
                onClick={() => setExcuse(false)}
              />
              <Button
                label="Send"
                size="small"
                variant="main"
                unmet={reason.trim() ? null : "Add a reason first"}
                onClick={() => {
                  setExcuse(false);
                  setReason("");
                }}
              />
            </>
          }
        >
          <TextArea
            aria-label="Reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </Dialog>
      </Sample>
    </Samples>
  );
}

export const GALLERY_FIELD_SECTIONS: readonly GallerySection[] = [
  { name: "Field set: text, area and search", body: <Fields /> },
  { name: "Picker, and the date and time fields", body: <Pickers /> },
];
