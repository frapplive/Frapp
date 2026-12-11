"use client";

import { Checkbox } from "../../ui/checkbox";
import { CopyButton } from "../../ui/copy-button";

/**
 * The notice an officer pastes into their Discord server.
 *
 * Written for the members who will read it: what is happening, who will be
 * able to read it, and what to do if they object. It names no date (Frapp
 * doesn't know when the export runs) and no chapter (the server already is
 * the chapter). "The same people" is what the import keeps: nothing private
 * in Discord becomes readable by the whole chapter by default
 * (spec/behavior/chat/README.md).
 */
export const DISCORD_NOTICE =
  "Heads up: we're moving this server's message history into Frapp, our " +
  "chapter's new app. Old messages come along, and each channel stays " +
  "readable by the same people who can read it here. If there's anything " +
  "you posted that you'd rather not carry over, delete it or tell an " +
  "officer before we move it.";

/**
 * The compliance step.
 *
 * A deliberate friction point, not a technical control: Frapp cannot verify
 * that a notice was posted in someone else's Discord server. What makes it
 * more than a decorative checkbox is where the answer goes: the API refuses
 * to create an import without it, and `discord_imports.consent_acknowledged_at`
 * is NOT NULL, so no import anywhere skipped this screen.
 *
 * It asks for one thing and hands over the means to do it (owner,
 * 2026-11-06): one line, the notice ready to copy, and the box. Copying is
 * the means, not the answer; only the box is.
 */
export function ConsentStep({
  acknowledged,
  onChange,
}: {
  acknowledged: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      <p className="fr:m-0 fr:text-label fr:text-text-muted">
        Post this in your Discord, then give members time to respond before you
        export.
      </p>

      <figure className="fr:m-0 fr:overflow-hidden fr:rounded-group fr:border fr:border-line fr:bg-raised">
        <div className="fr:flex fr:items-center fr:justify-between fr:gap-3 fr:border-b fr:border-line fr:py-1 fr:pr-1 fr:pl-control-inset">
          <figcaption className="fr:text-meta fr:font-semibold fr:text-text-muted">
            Message for your server
          </figcaption>
          <CopyButton
            value={DISCORD_NOTICE}
            label="Copy message"
            failed="Select the message and copy it manually."
          />
        </div>
        <p className="fr:m-0 fr:select-text fr:px-control-inset fr:py-3 fr:text-body fr:text-text">
          {DISCORD_NOTICE}
        </p>
      </figure>

      <Checkbox checked={acknowledged} onCheckedChange={onChange}>
        I posted it in our Discord server.
      </Checkbox>
    </div>
  );
}
