import type { ComponentProps } from "react";
import { NoticeStrip } from "@repo/ui/web/notice-strip";
import { cn } from "../ui/cn";
import { Glass } from "@repo/ui/web/glass";

/** A notice over the page, on glass as the shell's other chrome is. */
export function ShellBar(props: ComponentProps<typeof NoticeStrip>) {
  return (
    <Glass
      className={cn(
        "fr:shrink-0 fr:rounded-group",
        props.tone === "warn" && "fr:border-warn-edge",
      )}
    >
      <NoticeStrip {...props} />
    </Glass>
  );
}
