import type { Metadata } from "next";
import { shellPage } from "@/frapp/shell/pages";
import { ChannelReportsPage } from "@/frapp/settings/channel-reports-page";

const PATH = "/channel-reports";

export const metadata: Metadata = { title: shellPage(PATH).title };

/** A channel's reports, beside its conversation. */
export default function FrappChannelReportsPage() {
  return <ChannelReportsPage />;
}
