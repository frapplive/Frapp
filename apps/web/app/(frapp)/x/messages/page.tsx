import type { Metadata } from "next";
import { Suspense } from "react";
import { MessagesPage } from "@/frapp/chat/chat-pages";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/messages";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * Messages in the new Frapp (Stage 2, #6450): direct conversations beside
 * the one the address names. Served at `/messages` to an account previewing
 * the new app. The page reads its address, so it waits inside a Suspense
 * boundary.
 */
export default function NewFrappMessagesPage() {
  return (
    <Suspense>
      <MessagesPage />
    </Suspense>
  );
}
