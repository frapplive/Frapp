import { useState } from "react";
import { useRouter } from "expo-router";
import { SHELL_WORDS } from "@repo/validation";
import { asRoute } from "@/lib/href";
import { SHELL_PATHS, settingsPageRoute } from "../shell/places";
import { ActionBar } from "../ui/action-bar";
import { Header } from "../ui/header";
import type { MenuEntry } from "../ui/menu";
import { Screen } from "../ui/screen";
import { ViewSwitch } from "../ui/segments";
import { toast } from "../ui/toast";
import { HouseView } from "./gallery-house";
import { Controls, Forms, Layers, Lists } from "./gallery-sections";

type View = "controls" | "lists" | "forms" | "layers" | "house";

/**
 * The new Frapp's components on the phone, each in every state it has
 * (#6446): the one screen Paul looks at to pass Stage 1, and the screen a
 * builder opens to see what exists before drawing anything by hand.
 *
 * It is itself built from the components: a `Screen`, a `Header` with a
 * back arrow, a More menu and the page's views on a `ViewSwitch`, and an
 * `ActionBar` whose main action is greyed until its requirement is met.
 */
export function Gallery() {
  const router = useRouter();
  const [view, setView] = useState<View>("controls");
  const [linked, setLinked] = useState(false);
  const [said, setSaid] = useState("Nothing pressed yet");
  const more: MenuEntry[] = [
    // The member's own corners and spacing (#6720), here to try a set on
    // every component.
    {
      label: SHELL_WORDS.appearance,
      icon: "edit",
      onSelect: () => router.push(asRoute(settingsPageRoute({ id: "appearance" }))),
    },
    {
      label: linked ? "Remove the link" : "Add the link",
      icon: "link",
      onSelect: () => setLinked((before) => !before),
    },
    {
      // Stage 3H's batch sheet (#7423): the screens no board draws.
      label: "3H sheet",
      icon: "open",
      onSelect: () =>
        router.push({ pathname: SHELL_PATHS.gallery, params: { sheet: "index" } }),
    },
    {
      label: "Show a toast",
      icon: "notifications",
      onSelect: () => toast({ line: "Moved to Minutes" }),
    },
  ];
  return (
    <Screen
      header={
        <Header
          title="Gallery"
          lead="back"
          backTo="Messages"
          onLead={() => router.back()}
          more={more}
          views={
            <ViewSwitch
              label="Gallery views"
              value={view}
              onChange={setView}
              views={[
                { value: "controls", label: "Controls" },
                { value: "lists", label: "Lists" },
                { value: "forms", label: "Forms" },
                { value: "layers", label: "Layers" },
                { value: "house", label: "House" },
              ]}
            />
          }
        />
      }
      bar={
        <ActionBar
          summary={{
            title: linked ? "Link added" : "A link is needed",
            meta: said,
          }}
          main={{
            label: "Mark done",
            unmet: linked ? null : "Add the link first",
            onPress: () => setSaid("Mark done"),
          }}
        />
      }
    >
      {view === "controls" ? (
        <Controls say={setSaid} linked={linked} onLinked={setLinked} />
      ) : view === "lists" ? (
        <Lists say={setSaid} />
      ) : view === "forms" ? (
        <Forms say={setSaid} />
      ) : view === "layers" ? (
        <Layers say={setSaid} />
      ) : (
        <HouseView />
      )}
    </Screen>
  );
}
