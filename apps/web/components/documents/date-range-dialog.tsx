"use client";

import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";

type DateRange = { from: string | null; to: string | null };

const UNREADABLE = "Try a date like September 1 or 9/1.";

/** Why a range can't be applied, or `null` when it can. */
function dateRangeProblem({ from, to }: DateRange): string | null {
  if (from && to && from > to) return "Pick an end on or after the start.";
  return null;
}

/**
 * Date added's Custom range (#6272): picked from the Date added row of the
 * Documents `FilterMenu`, it asks for a start and an end here, either one
 * enough, and applies on Apply. Google Drive's Date modified menu opens its
 * Custom date range the same way, and Gmail's search options keep their
 * dates in a box of their own rather than inside the list of presets. A
 * menu can't hold the fields: its typeahead would take the keys meant for
 * them.
 */
export function DateRangeDialog({
  open,
  range,
  onApply,
  onClose,
}: {
  open: boolean;
  /** The range that's set, to start from; `null` when none is. */
  range: DateRange | null;
  onApply: (range: DateRange) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-md">
        {/* Mounted per opening, so a cancelled edit starts fresh next time. */}
        {open ? (
          <RangeForm range={range} onApply={onApply} onClose={onClose} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function RangeForm({
  range,
  onApply,
  onClose,
}: {
  range: DateRange | null;
  onApply: (range: DateRange) => void;
  onClose: () => void;
}) {
  const id = useId();
  const [from, setFrom] = useState(range?.from ?? "");
  const [to, setTo] = useState(range?.to ?? "");
  // Apply was pressed with text a field couldn't read as a date: that field
  // says how to write one, rather than the range quietly losing that end.
  const [tried, setTried] = useState(false);
  // What each field holds as typed: its value is "" while that is unreadable.
  const [typed, setTyped] = useState({ from: "", to: "" });
  const picked: DateRange = { from: from || null, to: to || null };
  const problem = dateRangeProblem(picked);
  // Nothing in either field: Apply waits for a date.
  const empty =
    picked.from === null &&
    picked.to === null &&
    typed.from.trim() === "" &&
    typed.to.trim() === "";
  const unreadable = (value: string) => (text: string) =>
    tried && !value && text.trim() !== "" ? UNREADABLE : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (problem || empty) return;
    const stray =
      (!picked.from && typed.from.trim() !== "") ||
      (!picked.to && typed.to.trim() !== "");
    if (stray) {
      setTried(true);
      return;
    }
    onApply(picked);
    onClose();
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={submit}>
      <DialogHeader>
        <DialogTitle>Custom range</DialogTitle>
      </DialogHeader>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-from`}>From</Label>
          <DateField
            id={`${id}-from`}
            lean="back"
            value={from}
            onChange={setFrom}
            onInput={(event) => {
              const from = event.currentTarget.value;
              setTyped((t) => ({ ...t, from }));
            }}
            error={unreadable(from)}
            autoFocus
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-to`}>To</Label>
          <DateField
            id={`${id}-to`}
            lean="back"
            value={to}
            onChange={setTo}
            onInput={(event) => {
              const to = event.currentTarget.value;
              setTyped((t) => ({ ...t, to }));
            }}
            error={(text) => problem ?? unreadable(to)(text)}
          />
        </div>
      </div>
      <DialogFooter>
        <Button type="button" variant="secondary" size="sm" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={problem !== null || empty}>
          Apply
        </Button>
      </DialogFooter>
    </form>
  );
}
