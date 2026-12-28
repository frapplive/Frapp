import { Linking } from "react-native";
import {
  DIRECTORY_WORDS as WORDS,
  dialable,
  type MemberFact,
} from "@repo/hooks";
import { memberFactCopy, type MemberDetail } from "@repo/hooks/member-page";
import { MEMBER_CONTACT_COPY } from "@repo/validation";
import { Menu, useMenu, type MenuEntry } from "@repo/ui/phone/menu";
import { Group } from "@repo/ui/phone/group";
import { copyText } from "@repo/ui/phone/copy";
import { FactRow } from "@repo/ui/phone/fact";

const go = (address: string) =>
  void Linking.openURL(address).catch(() => undefined);

/** What a member shares to be reached by: a row of its own over their facts. */
export function memberContacts({
  phone,
  email,
}: {
  phone: string | null;
  email: string | null;
}) {
  return [
    ...(phone
      ? [
          {
            label: WORDS.call,
            icon: "phone" as const,
            onSelect: () => go(`tel:${dialable(phone)}`),
          },
          {
            label: WORDS.text,
            icon: "chat" as const,
            onSelect: () => go(`sms:${dialable(phone)}`),
          },
        ]
      : []),
    ...(email
      ? [
          {
            label: WORDS.email,
            icon: "email" as const,
            onSelect: () => go(`mailto:${email}`),
          },
        ]
      : []),
  ];
}

/** Everything a member's page says about them, one label and value to a row. */
export function MemberFacts({
  facts,
  details,
  points,
}: {
  facts: readonly MemberFact[];
  /** The chapter's own fields, and what the member can't do right now. */
  details: readonly MemberDetail[];
  /** Their total and place, and their history for whoever reads the ledger. */
  points: {
    label: string;
    total: string;
    place: string | null;
    onOpen?: () => void;
  } | null;
}) {
  if (facts.length === 0 && details.length === 0 && !points) return null;
  return (
    <Group>
      {facts.map((fact) => (
        <ContactRow key={`${fact.key} ${fact.value}`} fact={fact} />
      ))}
      {details.map((detail) => (
        <FactRow key={detail.id} label={detail.label} value={detail.value} />
      ))}
      {points ? (
        <FactRow
          label={points.label}
          value={points.total}
          word={points.place}
          opens={points.onOpen !== undefined}
          track="Points"
          onPress={points.onOpen}
        />
      ) : null}
    </Group>
  );
}

/**
 * One fact. A number or an email opens what can be done with it beside it, as
 * Contacts and WhatsApp do: Call, Text and Copy, or Email and Copy.
 */
function ContactRow({ fact }: { fact: MemberFact }) {
  const menu = useMenu();
  const copy = memberFactCopy(fact);
  if (!copy) return <FactRow label={fact.label} value={fact.value} />;
  const value = fact.raw ?? fact.value;
  const entries: MenuEntry[] = [
    ...memberContacts({
      phone: fact.key === "phone" ? value : null,
      email: fact.key === "email" ? value : null,
    }),
    {
      label: copy.label,
      track: "member-facts: copy label",
      icon: "copy",
      onSelect: () =>
        copyText(
          value,
          MEMBER_CONTACT_COPY.copied,
          "Copy contact",
          copy.failed,
        ),
    },
  ];
  return (
    <>
      <FactRow
        label={fact.label}
        value={fact.value}
        link
        track="member-facts: contact"
        onPress={menu.openAt}
      />
      <Menu
        at={menu.at}
        entries={entries}
        onClose={menu.close}
        label={fact.label}
      />
    </>
  );
}
