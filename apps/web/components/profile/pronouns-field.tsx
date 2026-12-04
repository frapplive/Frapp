"use client";

import {
  PRONOUN_SUGGESTIONS,
  PRONOUNS_MAX_LENGTH,
  PROFILE_FIELD_COPY,
} from "@repo/validation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const copy = PROFILE_FIELD_COPY.pronouns;

/**
 * Pronouns on `/profile` (#6780, Paul's picks 2026-12-04): an optional field
 * under Name, typed freely, with she/her, he/him and they/them as chips under
 * it, as Instagram, Handshake and Medium draw it. A chip fills the field and
 * is lit while the field holds it; pressing a lit one clears the field.
 * The phone's Edit profile sheet draws the same field and chips.
 */
export function PronounsField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const current = value.trim().toLowerCase();
  return (
    <div className="grid gap-2">
      <Label htmlFor="pronouns">{copy.label}</Label>
      <Input
        id="pronouns"
        value={value}
        maxLength={PRONOUNS_MAX_LENGTH}
        autoComplete="off"
        onChange={(event) => onChange(event.target.value)}
        placeholder={copy.placeholder}
      />
      <div
        role="group"
        aria-label={copy.suggestionsLabel}
        className="flex flex-wrap gap-2"
      >
        {PRONOUN_SUGGESTIONS.map((suggestion) => {
          const on = current === suggestion;
          return (
            <Button
              key={suggestion}
              type="button"
              variant={on ? "tinted" : "secondary"}
              size="toolbar"
              className="rounded-full font-semibold"
              aria-pressed={on}
              onClick={() => onChange(on ? "" : suggestion)}
            >
              {suggestion}
            </Button>
          );
        })}
      </div>
    </div>
  );
}
