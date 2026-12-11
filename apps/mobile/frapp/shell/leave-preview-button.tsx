import { PREVIEW_WORDS } from "@repo/validation";
import { Button } from "../ui/button";
import { useLeavePreview } from "./use-leave-preview";

/**
 * The preview's way out, on the screens that stand in for the whole new
 * tree: the gate's stop screens and the layout's own error (3H, #7693). The
 * Profile tab's menu carries it for everyone the gate lets through; an
 * account stopped on one of these can't reach that menu, and the launch
 * jump would bring them back every time. It goes with the preview switch at
 * the flip.
 */
export function LeavePreviewButton() {
  const { leave, leaving } = useLeavePreview();
  return (
    <Button
      variant="quiet"
      label={PREVIEW_WORDS.leave}
      pending={leaving}
      onPress={leave}
    />
  );
}
