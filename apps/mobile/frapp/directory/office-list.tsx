import { StyleSheet, View } from "react-native";
import {
  DIRECTORY_WORDS as WORDS,
  useMemberDisplayNames,
  type DirectoryOfficeSection,
} from "@repo/hooks";
import { useOfficeList } from "@repo/hooks/office-list";
import { color, size, space } from "@repo/theme/phone";
import { Face } from "@repo/ui/phone/face";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { LinkButton } from "@repo/ui/phone/link-button";
import { Symbol } from "@repo/ui/phone/symbol";

/**
 * "Sorted by office" on the phone (R8Phones' third screen), web's
 * `frapp/directory/office-list.tsx`: who holds what, by tier, so "who is the
 * Treasurer" needs no search. A row is the office with its dot, then who
 * holds it under it: one member's name, "9 people" with up to three faces,
 * or "Nobody yet". What is cut, and what a row opens, is web's too
 * (`@repo/hooks/office-list`).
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
  const list = useOfficeList(sections, { onOpen, onShowRole });
  return (
    <>
      {list.map(({ section, showAll, rows }) => (
        <View key={section.key}>
          <SectionHeader
            title={section.title}
            count={section.rows.length}
            action={
              showAll ? (
                <LinkButton
                  track="office-list: show all"
                  size="meta"
                  label={WORDS.showAll(section.rows.length)}
                  onPress={showAll}
                />
              ) : undefined
            }
          />
          <Group>
            {rows.map((row) => (
              <Row
                key={row.role.id}
                size="base"
                lead={
                  row.one ? (
                    <Face
                      name={row.one.name}
                      src={faces.avatarFor(row.one.member.user_id)}
                      tint={faces.avatarTintFor(row.one.member.user_id)}
                    />
                  ) : (
                    <View style={styles.dot} />
                  )
                }
                title={row.role.name}
                meta={row.who}
                trailing={
                  <>
                    {row.faces.length > 0 ? (
                      <View style={styles.faces}>
                        {row.faces.map((holder) => (
                          <Face
                            key={holder.member.user_id}
                            size="small"
                            name={holder.name}
                            src={faces.avatarFor(holder.member.user_id)}
                            tint={faces.avatarTintFor(holder.member.user_id)}
                          />
                        ))}
                      </View>
                    ) : null}
                    {row.open ? (
                      <Symbol name="open" size="small" tint={color.textFaint} />
                    ) : null}
                  </>
                }
                onOpen={row.open}
              />
            ))}
          </Group>
        </View>
      ))}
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
