/**
 * Chapter settings → one module (#6030): the screen lives in
 * `components/settings/modules/module-settings-screen.tsx`, beside its parts
 * (everything under `app/` ships as a route module).
 */
import { ModuleSettingsScreen } from "@/components/settings/modules/module-settings-screen";
import { withSettingsHandoff } from "@/lib/links/settings-handoff";

// An arrival from outside opens its page in the new Settings (3F10, #7452).
export default withSettingsHandoff("/module-settings", ModuleSettingsScreen);
