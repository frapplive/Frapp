import { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  DIRECTORY_WORDS as WORDS,
  OFFICE_PREVIEW_COUNT,
  useMemberDisplayNames,
  type DirectoryOfficeSection,
} from "@repo/hooks";
import { color, size, space } from "../theme";
import { Face } from "../ui/face";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Symbol } from "../ui/symbol";

/** How many faces a role held by several shows before its count. */
const FACES_SHOWN = 3;

/**
 * "Sorted by office" on the phone (R8Phones' third screen), web's
 * `frapp/directory/office-list.tsx`: who holds what, by tier, so "who is the
 * Treasurer" needs no search. A row is the office with its dot, then who
 * holds it under it: one member's name, "9 people" with up to three faces,
 * or "Nobody yet". The top tier shows in full; the rest are cut, with
 * "Show all N" in their heading. Opening a row held by one person opens
 * them; held by several, it narrows the list to that role's holders.
 */
export function OfficeList({
  sections,
  onOpen,
  onShowRole,
}: {
  sections: readonly DirectoryOfficeSection[];
  onOpen: (userId: string) => void;
  onShowRole: (roleId: string) => void;
}) {
  const faces = useMemberDisplayNames();
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  return (
    <>
      {sections.map((section) => {
        const whole = !section.cut || opened.has(section.key);
        const shown = whole
          ? section.rows
          : section.rows.slice(0, OFFICE_PREVIEW_COUNT);
        const cuts = section.cut && section.rows.length > OFFICE_PREVIEW_COUNT;
        return (
          <View key={section.key}>
            <SectionHeader
              title={section.title}
              count={section.rows.length}
              action={
                cuts && !whole ? (
                  <LinkButton
                    size="meta"
                    label={WORDS.showAll(section.rows.length)}
                    onPress={() =>
                      setOpened((current) => new Set([...current, section.key]))
                    }
                  />
                ) : undefined
              }
            />
            <Group>
              {shown.map(({ role, holders }) => {
                const one = holders.length === 1 ? holders[0]! : null;
                const open = one
                  ? () => onOpen(one.member.user_id)
                  : holders.length > 1
                    ? () => onShowRole(role.id)
                    : undefined;
                const who = one
                  ? one.name
                  : holders.length > 1
                    ? WORDS.people(holders.length)
                    : WORDS.nobodyYet;
                return (
                  <Row
                    key={role.id}
                    size="base"
                    lead={
                      one ? (
                        <Face
                          name={one.name}
                          src={faces.avatarFor(one.member.user_id)}
                          tint={faces.avatarTintFor(one.member.user_id)}
                        />
                      ) : (
                        <View style={styles.dot} />
                      )
                    }
                    title={role.name}
                    meta={who}
                    trailing={
                      <>
                        {holders.length > 1 ? (
                          <View style={styles.faces}>
                            {holders.slice(0, FACES_SHOWN).map((holder) => (
                              <Face
                                key={holder.member.user_id}
                                size="small"
                                name={holder.name}
                                src={faces.avatarFor(holder.member.user_id)}
                                tint={faces.avatarTintFor(
                                  holder.member.user_id,
                                )}
                              />
                            ))}
                          </View>
                        ) : null}
                        {open ? (
                          <Symbol
                            name="open"
                            size="small"
                            tint={color.textFaint}
                          />
                        ) : null}
                      </>
                    }
                    onOpen={open}
                  />
                );
              })}
            </Group>
          </View>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  dot: {
    width: size.dot,
    height: size.dot,
    borderRadius: size.dot,
    marginHorizontal: space[3],
    backgroundColor: color.textFaint,
  },
  faces: { flexDirection: "row", gap: space[0.5] },
});
