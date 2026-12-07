"use client";

import * as React from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";

import { cn } from "@/lib/utils";

/*
 * The current app's hover tip, on the same Radix primitive the new tree's
 * `HoverWord` uses (`frapp/ui/hover-word.tsx`), in this app's popover paint
 * (`./popover.tsx`): elevated fill, hairline border, no shadow. Shows on
 * hover and on keyboard focus, and Radix ties the open tip to its trigger
 * with `aria-describedby`, so a screen reader hears it on focus too. Touch
 * has no hover, so nothing a member needs to act lives only in a tip.
 */
const TooltipProvider = TooltipPrimitive.Provider;

const Tooltip = TooltipPrimitive.Root;

const TooltipTrigger = TooltipPrimitive.Trigger;

const TooltipContent = React.forwardRef<
  React.ElementRef<typeof TooltipPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Content>
>(({ className, sideOffset = 6, ...props }, ref) => (
  <TooltipPrimitive.Portal>
    <TooltipPrimitive.Content
      ref={ref}
      sideOffset={sideOffset}
      collisionPadding={8}
      className={cn(
        "pointer-events-none z-50 max-w-xs rounded-md border border-border bg-popover px-3 py-1.5 text-xs font-medium text-popover-foreground data-[state=delayed-open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=delayed-open]:fade-in-0",
        className,
      )}
      {...props}
    />
  </TooltipPrimitive.Portal>
));
TooltipContent.displayName = TooltipPrimitive.Content.displayName;

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider };
