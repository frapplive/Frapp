import type { Metadata } from "next";
import { Suspense } from "react";
import { ChatPage } from "@/frapp/chat/chat-pages";
import { shellPage } from "@/frapp/shell/pages";

const PATH = "/chat";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * Chat in the new Frapp (Stage 2, #6450): the channel the address names.
 * Served at `/chat` to an account previewing the new app. The page reads
 * its address, so it waits inside a Suspense boundary.
 */
export default function NewFrappChatPage() {
  return (
    <Suspense>
      <ChatPage />
    </Suspense>
  );
}
