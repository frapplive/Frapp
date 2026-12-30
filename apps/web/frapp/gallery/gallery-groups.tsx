"use client";

import type { ReactNode } from "react";
import {
  BETWEEN_WORDS,
  CONVERSATION_MENU_WORDS,
  moreLabel,
  NEW_MESSAGE_WORDS,
} from "@repo/validation";
import { smallPlateStates } from "@repo/ui/states/plate";
import { ChapterMark } from "@repo/ui/web/chapter-mark";
import { Chip } from "@repo/ui/web/chip";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { Face } from "@repo/ui/web/face";
import { FaceStack } from "@repo/ui/web/face-stack";
import { Group } from "@repo/ui/web/group";
import { LinkButton } from "@repo/ui/web/link-button";
import { MoreMenu, type MenuEntry } from "@repo/ui/web/menu";
import { Plate } from "@repo/ui/web/plate";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { ToField } from "@repo/ui/web/to-field";
import { ComposerClosed } from "../chat/composer-held";
import { PaneHeader } from "../ui/pane-header";
import { LONG_NAME, PEOPLE, Sample } from "./gallery-kit";

const noop = () => {};
const FRAME_CLASS =
  "fr:overflow-hidden fr:rounded-group fr:border fr:border-line fr:bg-pane";

const CHAPTER = smallPlateStates["a chapter with no school yet"]!.props;
const EXEC = ["President", "Vice president", "Treasurer"];
const TWO_CHAPTERS = [{ kind: "chapter" }, { kind: "chapter" }];

const MENU: MenuEntry[] = [
  { label: CONVERSATION_MENU_WORDS.name, icon: "edit", onSelect: noop },
  { label: CONVERSATION_MENU_WORDS.people, icon: "people", onSelect: noop },
  "separator",
  {
    label: CONVERSATION_MENU_WORDS.leave,
    icon: "leave",
    danger: true,
    onSelect: noop,
  },
];

/** A group's header over what stands under it. */
function Open({
  title,
  people,
  children,
}: {
  title: string;
  /** Everyone but the member. */
  people: readonly { name: string; tint: (typeof PEOPLE)[number]["tint"] }[];
  children?: ReactNode;
}) {
  return (
    <div className={FRAME_CLASS}>
      <PaneHeader
        title={title}
        lead={
          <span aria-hidden="true">
            <FaceStack ringed>
              {people.slice(0, 3).map(({ name, tint }) => (
                <Face key={name} name={name} tint={tint} size="medium" />
              ))}
            </FaceStack>
          </span>
        }
        meta={BETWEEN_WORDS.groupLine(
          people.length + 1,
          people.length > 0 ? TWO_CHAPTERS : TWO_CHAPTERS.slice(1),
        )}
        panes={<MoreMenu label={moreLabel(title)} entries={MENU} />}
      />
      {children}
    </div>
  );
}

/** A group of several chapters, from who it is to until everyone has left. */
export function GroupsBetweenChapters() {
  const three = PEOPLE.slice(0, 3);
  const many = [...PEOPLE.map(({ name }) => name), LONG_NAME];
  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      <Sample stack label="open, with the name somebody gave it">
        <Open title="Mixer plan" people={three} />
      </Sample>
      <Sample stack label="not written in yet, named for its people">
        <Open title="Elias, Devin, Sam" people={three}>
          <EmptyPlace place="channel" />
        </Open>
      </Sample>
      <Sample stack label="everyone else has left">
        <Open title="Group message" people={[]}>
          <ComposerClosed line={BETWEEN_WORDS.closed} />
        </Open>
      </Sample>
      <Sample stack label="a new message to several people">
        <ToField
          label={NEW_MESSAGE_WORDS.to}
          inputLabel={NEW_MESSAGE_WORDS.to}
          chips={many.map((name) => (
            <Chip
              key={name}
              label={name}
              lead={
                <Face
                  name={name}
                  tint={PEOPLE.find((person) => person.name === name)?.tint}
                  size="small"
                />
              }
              onRemove={noop}
              removeLabel={NEW_MESSAGE_WORDS.remove(name)}
            />
          ))}
          onBackspaceEmpty={noop}
          value=""
          onChange={noop}
        />
      </Sample>
      <Sample stack label="a chapter whose exec board can be messaged together">
        <Plate
          color={CHAPTER.color}
          over="Westfield University"
          name={CHAPTER.name}
          lead={
            <ChapterMark
              name={CHAPTER.name}
              text={null}
              size="bare"
              on={CHAPTER.color}
            />
          }
        />
        <SectionHeader
          title={BETWEEN_WORDS.execBoard}
          action={
            <LinkButton
              label={BETWEEN_WORDS.messageAll}
              track="Message all"
              onClick={noop}
            />
          }
        />
        <Group>
          {three.map(({ name, tint }, index) => (
            <Row
              key={name}
              lead={<Face name={name} tint={tint} size="medium" />}
              title={name}
              meta={EXEC[index]}
              track="gallery: person"
              onOpen={noop}
            />
          ))}
        </Group>
      </Sample>
    </div>
  );
}
