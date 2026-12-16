/**
 * One channel's settings, on the phone (#6031): the screen lives in
 * `components/chat/channel-settings-screen.tsx`, where its spec sits beside
 * it (everything under `app/` ships as a route module).
 */
import ChannelSettingsScreen from "@/components/chat/channel-settings-screen";
import { withSettingsHandoff } from "@/lib/links/settings-handoff";

// An arrival from outside opens the channel's details in the new look
// (#6450, `settings-handoff.tsx`).
export default withSettingsHandoff("/channel-settings", ChannelSettingsScreen);
