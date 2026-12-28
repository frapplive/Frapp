"use client";

import { useState } from "react";
import { Field, TextArea, TextField } from "@repo/ui/web/field";
import { IconButton } from "@repo/ui/web/icon-button";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { Symbol } from "@repo/ui/web/symbol";
import type { GallerySection } from "./gallery-sections";
import { Sample, Samples } from "./gallery-kit";

/**
 * What the browser and the operating system would draw on their own, as the
 * new tree draws it instead (#6721): styled once, in `@repo/theme/frapp.css`'s
 * base layer, so no screen styles its own. Each sample is something to do to
 * it: hover, scroll, select, tab, autofill.
 *
 * Shown in other sections, because the component draws its own: a check
 * (Checkbox; the new tree has no radio, Choice does that job), the
 * right-click menu (Menu), and the fields (the field sections). Not here because the new tree
 * never shows them: a native date, time or `<select>` (lint rejects each;
 * `DateField` and `Picker` are in the field sections), a number spinner or a
 * resize handle (the base layer hides both), and the browser's tooltip (lint
 * rejects a `title` attribute). Dragging a face or the chapter's mark does
 * nothing anywhere.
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
                  <Symbol
                    name="channel"
                    size="small"
                    className="fr:text-text-faint"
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
          Chapter meeting moved to the Founders Room at 7. Bring your sign-in
          sheet if you haven&apos;t turned it in.
        </p>
        <Field label="Notes">
          <TextArea defaultValue="Select these words, or click to place the caret." />
        </Field>
      </Sample>
      <Sample
        stack
        label="Autofill: the field keeps its words, with no yellow or blue behind them"
      >
        <Field label="Email">
          <TextField
            type="email"
            name="email"
            autoComplete="email"
            placeholder="name@chapter.org"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
      </Sample>
      <Sample label="Tab to it: the white ring, never the browser's outline. Hover: a word, never the browser's tooltip">
        <IconButton symbol="notifications" label="Notifications" />
      </Sample>
    </Samples>
  );
}

export const GALLERY_DEFAULT_SECTIONS: readonly GallerySection[] = [
  { name: "What the browser draws", body: <BrowserDefaults /> },
];
