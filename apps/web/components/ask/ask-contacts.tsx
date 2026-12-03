"use client";

import type { AskContact } from "@repo/validation";
import { ContactDetailRow } from "@/components/members/contact-row";
import { DETAIL_LIST } from "@/components/members/member-detail-rows";

/**
 * The contact cards under an Ask answer (`answer.contacts`, Paul
 * 2026-12-03): for each member, their name over the member sheet's own Phone
 * and Email rows, copy glyph and all ({@link ContactDetailRow}). The server
 * fills them in; the model that wrote the answer never saw either. The
 * phone's twin is `apps/mobile/components/ask/ask-contacts.tsx`.
 */
export function AskContacts({
  contacts,
}: {
  contacts: readonly AskContact[] | null | undefined;
}) {
  if (!contacts?.length) return null;
  return (
    <div className="space-y-3">
      {contacts.map((contact) => (
        <section key={contact.user_id} aria-label={contact.name}>
          <p className="mb-1 text-caption text-muted-foreground">
            {contact.name}
          </p>
          <dl className={DETAIL_LIST}>
            {contact.phone ? (
              <ContactDetailRow
                kind="phone"
                name={contact.name}
                value={contact.phone}
              />
            ) : null}
            {contact.email ? (
              <ContactDetailRow
                kind="email"
                name={contact.name}
                value={contact.email}
              />
            ) : null}
          </dl>
        </section>
      ))}
    </div>
  );
}
