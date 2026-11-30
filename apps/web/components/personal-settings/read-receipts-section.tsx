"use client";

import { READ_RECEIPTS_COPY, useReadReceiptsSetting } from "@repo/hooks";
import { PERSONAL_SETTINGS_COPY } from "@repo/validation";
import { SettingSwitchSection } from "@/components/personal-settings/setting-switch-section";

/**
 * The Read receipts switch (#5519, Paul, 2026-11-18), under Settings › Chat ›
 * Direct messages on both apps (#6032). Two-way, as WhatsApp's
 * is; the copy and the write are `useReadReceiptsSetting`'s, shared with the
 * phone.
 */
export function ReadReceiptsSection() {
  return (
    <SettingSwitchSection
      id="read-receipts"
      heading={PERSONAL_SETTINGS_COPY.directMessages}
      copy={READ_RECEIPTS_COPY}
      setting={useReadReceiptsSetting()}
    />
  );
}
