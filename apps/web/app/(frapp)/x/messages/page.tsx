import type { Metadata } from "next";

export const metadata: Metadata = { title: "Messages" };

/**
 * Messages in the new Frapp, empty until the pilot builds it (Stage 2, #6440).
 * Served at `/messages` to an account previewing the new app.
 */
export default function NewFrappMessagesPage() {
  return (
    <header className="fr:flex fr:h-14 fr:items-center fr:border-b fr:border-line fr:px-5">
      <h1 className="fr:text-title fr:font-bold">Messages</h1>
    </header>
  );
}
