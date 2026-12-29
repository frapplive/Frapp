import type { Metadata } from "next";
import { ConnectPage } from "@/frapp/start/connect/connect-page";

export const metadata: Metadata = { title: "Connect" };

/** Connecting an AI app of your own, served at `/connect`. */
export default function NewFrappConnectPage() {
  return <ConnectPage />;
}
