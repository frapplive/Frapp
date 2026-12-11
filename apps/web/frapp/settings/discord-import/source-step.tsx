"use client";

import { Bot, Check, FileUp } from "lucide-react";
import type { ImportSource } from "@repo/hooks/discord-import/staged";
import { Face } from "../../ui/face";
import { Group, Row } from "../../ui/row";

export type { ImportSource };

/**
 * Which way the history gets in (#7697; P3HDiscord's first frame).
 *
 * Two genuine options, not a primary and a fallback. Connecting the bot is
 * easier and comes first when the environment supports it, but the export
 * upload is not deprecated and is not hidden: it keeps working if Discord
 * ever throttles one shared bot across every chapter, and it is the only
 * path when a chapter cannot install apps in its own server.
 *
 * Everything downstream is the same either way, except that only the bot
 * can read the server's roles, so only the bot path maps them and offers
 * "Same as Discord" for a private channel (#2818).
 *
 * Each option is a row with its sentence under it, as a settings group's
 * footnote: the sentences are longer than a row's meta line holds. The
 * picked one is on the held grey with a check; the bot, when it can't be
 * used here, is greyed and says why.
 */
export function SourceStep({
  value,
  onChange,
  botAvailable,
}: {
  value: ImportSource | null;
  onChange: (next: ImportSource) => void;
  botAvailable: boolean;
}) {
  const options: {
    key: ImportSource;
    title: string;
    hint: string;
    detail: string;
    icon: typeof Bot;
    disabled?: boolean;
  }[] = [
    {
      key: "bot",
      title: "Connect Discord",
      hint: "Recommended",
      detail: botAvailable
        ? "Add the Frapp bot to your server and we read the history for you. Nothing to download, nothing to upload. You will need the Manage Server permission in Discord."
        : "Not available in this environment. Use the export upload instead, which does the same job.",
      icon: Bot,
      disabled: !botAvailable,
    },
    {
      key: "upload",
      title: "Upload an export",
      hint: "Always works",
      detail:
        "Run DiscordChatExporter on your own machine and upload the result. More steps, but it needs nothing installed in your Discord server.",
      icon: FileUp,
    },
  ];

  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      <p className="fr:m-0 fr:text-label fr:text-text-muted">
        There are two ways to bring your Discord history into Frapp. Both end up
        in the same place, and both ask you the same questions about where each
        channel should land.
      </p>
      {options.map((option) => {
        const selected = value === option.key;
        const Icon = option.icon;
        return (
          <div key={option.key} className="fr:flex fr:flex-col fr:gap-1">
            <Group>
              <Row
                lead={
                  <Face name={option.title} shape="thing" size="medium">
                    <Icon aria-hidden="true" className="fr:size-icon-small" />
                  </Face>
                }
                title={option.title}
                meta={option.hint}
                // A greyed option opens nothing, so its title is plain words.
                onOpen={
                  option.disabled ? undefined : () => onChange(option.key)
                }
                current={selected}
                trailing={
                  selected ? (
                    <Check aria-hidden="true" className="fr:size-icon" />
                  ) : null
                }
                className={option.disabled ? "fr:opacity-disabled" : undefined}
              />
            </Group>
            <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
              {option.detail}
            </p>
          </div>
        );
      })}
    </div>
  );
}
