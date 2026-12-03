"use client";

import { Bell, Hash } from "lucide-react";
import { useState } from "react";
import { Field, TextArea, TextField } from "../ui/field";
import { IconButton } from "../ui/icon-button";
import { Group, Row } from "../ui/row";
import type { GallerySection } from "./gallery-sections";
import { Sample, Samples } from "./gallery-kit";

/**
 * What the browser and the operating system would draw on their own, as the
 * new tree draws it instead (#6721): styled once, in `@repo/theme/frapp.css`'s
 * base layer, so no screen styles its own. Each sample is something to do to
 * it: hover, scroll, select, tab, autofill.
 *
 * Not here because the new tree never shows them: a native date, time or
 * `<select>` (lint rejects each; `DateField` and `Picker` are in the field
 * sections), and the browser's tooltip (lint rejects a `title` attribute).
 */
const CHANNELS = [
  "announcements",
  "everyone",
  "brotherhood",
  "recruitment",
  "philanthropy",
  "social",
  "scholarship",
  "house-maintenance",
  "intramurals",
  "alumni-relations",
  "risk-management",
  "new-members",
];

function BrowserDefaults() {
  const [email, setEmail] = useState("");
  return (
    <Samples>
      <Sample label="Scroll bar: clear at rest, thin and neutral while the pointer is over the list">
        <div className="fr:h-picker-list fr:w-list-pane fr:overflow-y-auto">
          <Group>
            {CHANNELS.map((channel) => (
              <Row
                key={channel}
                size="compact"
                lead={
                  <Hash
                    aria-hidden="true"
                    className="fr:size-icon-small fr:text-text-faint"
                  />
                }
                title={channel}
              />
            ))}
          </Group>
        </div>
      </Sample>
      <Sample
        stack
        label="Selected text and the caret: the chapter's colour, the words white"
      >
        <p className="fr:max-w-dialog fr:text-body">
          Chapter meeting moved to the Founders Room at 7. Bring your dues form
          if you haven&apos;t turned it in.
        </p>
        <Field label="Notes">
          <TextArea defaultValue="Select these words, or click to place the caret." />
        </Field>
      </Sample>
      <Sample stack label="Autofill: the field keeps its own fill and words">
        <Field label="Email">
          <TextField
            type="email"
            name="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
      </Sample>
      <Sample label="Tab to it: the white ring, never the browser's outline. Hover: a word, never the browser's tooltip">
        <IconButton label="Notifications">
          <Bell aria-hidden="true" />
        </IconButton>
      </Sample>
    </Samples>
  );
}

export const GALLERY_DEFAULT_SECTIONS: readonly GallerySection[] = [
  { name: "What the browser draws", body: <BrowserDefaults /> },
];
