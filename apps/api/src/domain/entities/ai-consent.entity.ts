/**
 * The president's AI switches for one chapter (`chapter_ai_settings`,
 * #4308). Every chapter has a row from creation, all on, with `updated_at`
 * null until a president changes a switch; a missing row reads the same
 * (`AI_SWITCHES_ON_BY_DEFAULT`, #5294).
 */
export interface ChapterAiSettings {
  chapter_id: string;
  ask_enabled: boolean;
  meeting_notes_enabled: boolean;
  chat_source_enabled: boolean;
  /** The `nudges` switch: since #8258, only judging a reason for more time on a task. On by default (Paul, 2026-11-17). */
  nudges_enabled: boolean;
  updated_by: string | null;
  /** Null until a president changes a switch (#5294). */
  updated_at: string | null;
}

/**
 * One person's answer on one version of the AI sheet (`user_ai_consents`,
 * #4308). Only the row for the current version counts; no row is No.
 */
export interface UserAiConsent {
  user_id: string;
  sheet_version: number;
  accepted: boolean;
  answered_at: string;
}
