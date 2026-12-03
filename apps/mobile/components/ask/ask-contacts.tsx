import { View } from "react-native";
import type { AskContact } from "@repo/validation";
import { ContactRow } from "@/components/directory/contact-row";
import { ListSection, SectionHeader } from "@/components/list-section";

/**
 * The contact cards under an Ask answer (`answer.contacts`, Paul
 * 2026-12-03): for each member, their name and the profile's own Phone and
 * Email rows, copy glyph and all ({@link ContactRow}). The server fills them
 * in; the model that wrote the answer never saw either. Web's twin is
 * `apps/web/components/ask/ask-contacts.tsx`.
 */
export function AskContacts({
  contacts,
}: {
  contacts: readonly AskContact[] | null | undefined;
}) {
  if (!contacts?.length) return null;
  return (
    <View>
      {contacts.map((contact) => (
        <View key={contact.user_id}>
          <SectionHeader>{contact.name}</SectionHeader>
          <ListSection>
            {contact.phone ? (
              <ContactRow
                kind="phone"
                name={contact.name}
                value={contact.phone}
              />
            ) : null}
            {contact.email ? (
              <ContactRow
                kind="email"
                name={contact.name}
                value={contact.email}
              />
            ) : null}
          </ListSection>
        </View>
      ))}
    </View>
  );
}
