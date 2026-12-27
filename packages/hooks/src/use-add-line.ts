import { useState } from "react";

/**
 * The line a list's next row is typed on, as web's and the phone's `AddLine`
 * (`ui/sortable.tsx`) draw it: what was typed goes once it is taken, and stays
 * when it isn't (`onAdd` answers false, or its save fails). A second Enter
 * while one is being saved adds nothing, and what is typed meanwhile is the
 * next one.
 */
export function useAddLine(
  onAdd: (text: string) => boolean | Promise<boolean>,
) {
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const submit = () => {
    if (saving) return;
    const done = (taken: boolean) => {
      if (taken) setValue((now) => (now === value ? "" : now));
      setSaving(false);
    };
    const taken = onAdd(value);
    if (typeof taken === "boolean") return done(taken);
    setSaving(true);
    void taken.then(done, () => done(false));
  };
  return { value, setValue, submit };
}
