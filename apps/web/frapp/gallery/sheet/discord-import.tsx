"use client";

import { Bot, FileUp, Hash } from "lucide-react";
import { useState } from "react";
import { Button } from "../../ui/button";
import { Face } from "../../ui/face";
import { PageTitle } from "./page-title";
import { Pane, PaneBody } from "../../ui/pane";
import { PaneHeader } from "../../ui/pane-header";
import { Picker } from "../../ui/picker";
import { Group, Row } from "../../ui/row";
import { SectionHeader } from "../../ui/section-header";
import { StatusSymbol } from "../../ui/status-symbol";
import { Switch } from "../../ui/switch";

/**
 * Discord import (proposed, #7423), a page under Settings' Chat. A chapter
 * gets one import, so the page is the import: first how it comes in, then
 * one step at a time, the step's name in the header's line, Continue as
 * the one main action, greyed with its reason while something needs an
 * answer. Slack's importer and Notion's import walk the same way: pick the
 * source, map what comes over, review, run in the background, notify.
 */
export function DiscordImportSheet() {
  return (
    <Pane width="narrow" className="fr:mx-auto">
      <PaneHeader
        title="Import from Discord"
        back={{ to: "Chat settings", onBack: () => {} }}
      />
      <PaneBody>
        <PageTitle title="Import from Discord" />
        <SectionHeader title="How should it come over?" />
        <Group>
          <Row
            lead={<Face name="Connect Discord" shape="thing" size="medium"><Bot aria-hidden="true" className="fr:size-icon-small" /></Face>}
            title="Connect your server"
            meta="Channels, roles and messages, read by Frapp's bot"
            onOpen={() => {}}
          />
          <Row
            lead={<Face name="Upload an export" shape="thing" size="medium"><FileUp aria-hidden="true" className="fr:size-icon-small" /></Face>}
            title="Upload an export"
            meta="Channels and messages from DiscordChatExporter files"
            onOpen={() => {}}
          />
        </Group>
        <SectionHeader title="What comes over" />
        <Group>
          <Row title="Channels and their messages" meta="Authors show as names on messages, not accounts" trailing={<StatusSymbol status="done" word="Comes over" />} />
          <Row title="Roles" meta="Matched to yours; nobody is put in a role" trailing={<StatusSymbol status="done" word="Comes over" />} />
          <Row title="Members" meta="They join Frapp by invite, as anyone does" trailing={<StatusSymbol status="excused" word="Doesn't come over" />} />
        </Group>
      </PaneBody>
    </Pane>
  );
}

const CHANNELS = [
  { name: "general", meta: "Merges into #general · 12,408 messages", who: "same" },
  { name: "announcements", meta: "Merges into #announcements · 1,206 messages", who: "everyone" },
  { name: "exec-board", meta: "New channel · 3,870 messages", who: "restricted" },
  { name: "rush-2025", meta: "New channel · 940 messages", who: "same" },
  { name: "memes", meta: "Two Frapp channels share this name", who: null },
] as const;

const WHO = [
  { value: "same", label: "Same as Discord" },
  { value: "everyone", label: "Everyone" },
  { value: "restricted", label: "Restricted" },
] as const;

/** One step of it: the channels, each merged or new, and who reads it. */
export function DiscordChannelsSheet() {
  const [categories, setCategories] = useState(true);
  return (
    <Pane width="narrow" className="fr:mx-auto">
      <PaneHeader
        title="Import from Discord"
        back={{ to: "Roles", onBack: () => {} }}
        action={
          <Button variant="main" unmet="Pick a home for #memes first">
            Continue
          </Button>
        }
      />
      <PaneBody>
        <PageTitle title="Channels" meta="Import from Discord · Step 4 of 5" />
        <SectionHeader title="From the server" count="38 · 1 needs attention" />
        <Group>
          {CHANNELS.map((channel) => (
            <Row
              key={channel.name}
              lead={<Face name={channel.name} shape="thing" size="medium"><Hash aria-hidden="true" className="fr:size-icon-small" /></Face>}
              title={`#${channel.name}`}
              meta={channel.meta}
              trailing={
                channel.who ? (
                  <Picker label={`Who reads #${channel.name}`} value={channel.who} onChange={() => {}} options={WHO} />
                ) : (
                  <StatusSymbol status="waiting" word="Needs attention" />
                )
              }
            />
          ))}
        </Group>
        <Group>
          <Row
            title="Keep Discord's categories"
            meta="Channels land under the same headings"
            trailing={<Switch label="Keep Discord's categories" checked={categories} onCheckedChange={setCategories} />}
          />
        </Group>
      </PaneBody>
    </Pane>
  );
}
