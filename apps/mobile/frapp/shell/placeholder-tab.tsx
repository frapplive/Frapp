import { PLACEHOLDER_LINE } from "@repo/validation";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";
import { EmptyLine } from "../ui/states";

/**
 * A tab of the new Frapp that its stage of the cutover hasn't built yet
 * (#6440): the tab's large title and one line where its screen will be. A
 * tab has nothing under it to go back to, so its header draws no way back;
 * a pushed page's placeholder is `PlaceholderScreen`.
 */
export function PlaceholderTab({ title }: { title: string }) {
  return (
    <Screen header={<Header title={title} />}>
      <EmptyLine line={PLACEHOLDER_LINE} />
    </Screen>
  );
}
