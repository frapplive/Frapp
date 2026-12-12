"use client";

import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";
import { EYEBROW, MESSAGE_CARD } from "../chip";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { ChatMessage } from "@repo/chat-core/types";
import { parsePulsePayload } from "@repo/chat-core/integrations";

interface PulseCardProps {
  message: ChatMessage;
}

/**
 * Weekly chapter pulse card (`spec/behavior/chat/catch-up.md`).
 *
 * Server-originated aggregate summary of what matters this week, with
 * one-click navigation links to the underlying chapter modules. Malformed
 * payloads fall back to the plain-text `content` summary.
 */
export function PulseCard({ message }: PulseCardProps) {
  const payload = parsePulsePayload(message.payload);
  if (!payload) {
    return (
      <div className="mt-1 whitespace-pre-wrap break-words text-base">
        {message.content}
      </div>
    );
  }

  const isOfficerPulse = payload.sections.some(
    (s) => s.key === "tasks" || s.key === "hours" || s.key === "dues",
  );
  const eyebrow = isOfficerPulse ? "Officer pulse" : "Weekly pulse";

  return (
    <Card
      className={cn(
        MESSAGE_CARD,
        "border-l-2 border-l-primary/80 bg-card/95",
      )}
      data-testid="pulse-card"
    >
      <div className={cn(EYEBROW, "flex items-center gap-1.5 text-primary")}>
        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{eyebrow}</span>
      </div>
      <div className="mt-1.5 text-base font-semibold text-foreground">
        {payload.heading}
      </div>
      <ul className="mt-2.5 space-y-2">
        {payload.sections.map((section) => (
          <li
            key={section.key}
            className="flex flex-wrap items-center justify-between gap-2 text-sm"
          >
            <span className="text-foreground/90">{section.label}</span>
            <Link
              href={section.href}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-transparent px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>{section.cta}</span>
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
