import { PLACEHOLDER_LINE } from "@repo/validation";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";
import { EmptyLine } from "../ui/states";

/**
 * A page of the new Frapp that its stage of the cutover hasn't built yet
 * (#6440): the shell's header with the page's name and a way back, and one
 * line where the page will be. The family that builds the page replaces the
 * route's screen with its own.
 */
export function PlaceholderScreen({ title }: { title: string }) {
  return (
    <Screen header={<Header lead="back" title={title} />}>
      <EmptyLine line={PLACEHOLDER_LINE} />
    </Screen>
  );
}
