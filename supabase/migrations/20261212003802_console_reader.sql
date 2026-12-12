-- console_reader: read-only SQL on staging for the developer console's agents (#7764).
--
-- Agents ask the console's `staging_query` tool for counts, ids, timestamps
-- and status codes to find a bug's root cause or check a scale. Staging holds
-- a real chapter, so this role reads no column that names a person or holds
-- what a member wrote: names, emails, phones, message and comment text, file
-- names, any free text, all jsonb. The rule is `scripts/console-reader-rule.mjs`;
-- the list below is what `node scripts/console-reader-grants.mjs` printed from
-- the schema as of this migration, and the PGlite tier
-- `scripts/pglite/tiers/console-reader.mjs` checks every column the role holds
-- passes that rule.
--
-- How it is kept to reading:
-- 1. Grants: USAGE on `public`, then column-level SELECT only. No table-level
--    grant, no view (a view that is not security_invoker reads as its owner),
--    no function, no sequence. Default deny: a table or column added later is
--    unreadable until a migration grants it by the same rule. Nothing is
--    granted in auth, storage, vault or any other schema.
-- 2. The role's sessions are read-only by default, with a 5 s statement limit.
--    These are defaults the role could change in a session of its own; they
--    are not what keeps it to reading.
-- 3. The console (apps/console/src/staging-read.ts) runs every read in
--    `begin read only`, and first checks the statement's plan: it must reach
--    only public, pg_catalog and information_schema.
--
-- What this role gets that no grant here gave: PUBLIC's rights. Supabase grants
-- PUBLIC every right on pg_net's `net.http_request_queue` and
-- `net._http_response` (granted by supabase_admin, so a migration run as
-- postgres cannot revoke it). Through the console, (3) refuses both. A direct
-- login with the stored string could read and write them, as it could any
-- PUBLIC object; the string is a secret only the owner holds, for that reason.
--
-- BYPASSRLS: the role has no `auth.uid()`, so under row-level security it
-- would see no row; column grants still bind it. The other way, a
-- `using (true)` policy for it on each table, takes an ACCESS EXCLUSIVE lock
-- on every table on staging and production; rejected (#7764's plan).
--
-- NOLOGIN, no password: the owner gives the role a login and password on
-- staging by hand (the password is a secret, never in a migration). This file
-- also lands on production, where the role stays unable to log in until a
-- separate decision of the owner's.
--
-- Locks: a role and grants; no table is rewritten, no row written. GRANT takes
-- no lock that blocks reads or writes of a table.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'console_reader') then
    create role console_reader nologin noinherit bypassrls connection limit 3;
  end if;
end
$$;

alter role console_reader set default_transaction_read_only = on;
alter role console_reader set statement_timeout = '5s';
alter role console_reader set idle_in_transaction_session_timeout = '10s';

grant usage on schema public to console_reader;

grant select (user_id, chapter_id, kind, item_id, read_at) on public.activity_item_reads to console_reader;
grant select (user_id, chapter_id, kind, item_id, until, created_at) on public.activity_item_snoozes to console_reader;
grant select (user_id, chapter_id, created_at, updated_at) on public.activity_layouts to console_reader;
grant select (chapter_id, user_id, week_first_day, created_at) on public.activity_recap_pushes to console_reader;
grant select (user_id, chapter_id, started_at) on public.activity_unread_starts to console_reader;
grant select (id, conversation_id, chapter_id, user_id, position, chat_author_ids, created_at, suggestion_ids) on public.ai_ask_conversation_turns to console_reader;
grant select (id, chapter_id, member_id, user_id, created_at, updated_at, last_opened_at) on public.ai_ask_conversations to console_reader;
grant select (ask_id, chapter_id, user_id, created_at, updated_at) on public.ai_ask_feedback to console_reader;
grant select (trace_id, seq, round, kind, outcome, duration_ms, arg_bytes, result_chars, result_sources, cost_micro_usd) on public.ai_ask_trace_steps to console_reader;
grant select (id, chapter_id, member_id, user_id, prompt_version, model, effort, outcome, limit_kind, error_kind, is_follow_up, is_rephrase, read_chat, truncated, rounds, tool_calls, tool_failures, cost_micro_usd, duration_ms, sources_read, citations_kept, citations_dropped, left_out_messages, proposals, started_at, expires_at) on public.ai_ask_traces to console_reader;
grant select (id, window_id, chapter_id, member_id, user_id, created_at) on public.ai_diagnostics_exchanges to console_reader;
grant select (id, chapter_id, started_by, started_at, ends_at) on public.ai_diagnostics_windows to console_reader;
grant select (id, chapter_id, reported_by, subject_type, subject_id, quoted_user_ids, model, prompt_version, created_at, expires_at) on public.ai_reports to console_reader;
grant select (id, chapter_id, kind, status, requested_by, acting_user_id, attempt_count, max_attempts, lease_expires_at, created_at, updated_at, started_at, finished_at) on public.ai_runs to console_reader;
grant select (suggestion_id, chapter_id, member_id, decided_by, requested_for, ask_id, kind, source_type, decided_at, expires_at) on public.ai_suggestion_changes to console_reader;
grant select (id, chapter_id, batch_id, ordinal, run_id, requested_for, kind, source_type, source_id, quote_author_id, status, edited, decided_by, decided_at, result_id, notified_at, expires_at, created_at, ask_id, drew_on_chat, source_position) on public.ai_suggestions to console_reader;
grant select (id, chapter_id, user_id, run_id, provider, model, prompt_version, status, outcome, error_kind, reserved_cost_micro_usd, cost_micro_usd, cost_estimated, latency_ms, created_at, settled_at, audio_seconds) on public.ai_usage_events to console_reader;
grant select (id, poked_at, updated_at) on public.api_wake to console_reader;
grant select (id, chapter_id, department_id, created_at, updated_at) on public.backwork_courses to console_reader;
grant select (id, chapter_id, created_at) on public.backwork_departments to console_reader;
grant select (id, chapter_id, created_at) on public.backwork_professors to console_reader;
grant select (id, chapter_id, department_id, professor_id, uploader_id, year, assignment_type, assignment_number, is_redacted, created_at, ai_fill_started_at) on public.backwork_resources to console_reader;
-- public.birthday_posts: no column passes the rule.
grant select (id, user_id, chapter_id, created_at, revoked_at) on public.calendar_feeds to console_reader;
grant select (id, channel_id, user_id, last_read_at, updated_at, hidden_at) on public.channel_read_receipts to console_reader;
grant select (id, chapter_id, occurred_at) on public.chapter_activation_milestones to console_reader;
grant select (chapter_id, ask_enabled, meeting_notes_enabled, chat_source_enabled, updated_by, updated_at, nudges_enabled) on public.chapter_ai_settings to console_reader;
grant select (id, chapter_id, actor_user_id, target_type, scope, member_visible, created_at) on public.chapter_audit_log to console_reader;
grant select (id, chapter_id, type, required, visibility, sensitive, sort, created_at, updated_at) on public.chapter_custom_fields to console_reader;
grant select (id, chapter_id, rank, capabilities, core, created_at, updated_at, folded_role_id, folded_at) on public.chapter_custom_roles to console_reader;
grant select (id, founded_year, source, created_at) on public.chapter_directory to console_reader;
grant select (id, chapter_id, requested_by, founded_year, status, created_at) on public.chapter_directory_requests to console_reader;
grant select (id, chapter_id, sort_order, created_at, pinned_at, who_can_see) on public.chapter_document_folders to console_reader;
grant select (id, user_id, chapter_id, folder_id, document_id, created_at) on public.chapter_document_stars to console_reader;
grant select (id, chapter_id, sort_order, created_at) on public.chapter_document_types to console_reader;
grant select (id, chapter_id, uploaded_by, created_at, content_type, byte_size, effective_date, pinned_at, drive_modified_at, who_can_see, drive_held_folder_id, drive_link_status, drive_synced_at, meeting_id) on public.chapter_documents to console_reader;
grant select (id, chapter_id, connected_by, status, sync_due_at, sync_lease_until, last_synced_at, synced_count, skipped_count, created_at, who_can_see, folders_left_out) on public.chapter_drive_connections to console_reader;
grant select (id, chapter_id, document_id, linked_by, proven, sync_due_at, sync_lease_until, created_at) on public.chapter_drive_links to console_reader;
grant select (chapter_id, cadence, active_amount_cents, new_member_amount_cents, alumni_amount_cents, installments_allowed, late_fee_cents, grace_days, scholarship_pool_cents, created_at, updated_at, installment_count) on public.chapter_dues_config to console_reader;
grant select (chapter_id, updated_at, updated_by) on public.chapter_goals to console_reader;
grant select (id, chapter_id, kind, mentionable, pledge_class_id, class_year, created_at, updated_at) on public.chapter_groups to console_reader;
grant select (id, form_id, created_at) on public.chapter_interest_form_labels to console_reader;
grant select (id, chapter_id, is_open, ask_referrer, replaced_at, created_by, created_at, updated_at) on public.chapter_interest_forms to console_reader;
grant select (id, chapter_id, position, created_at, updated_at) on public.chapter_pledge_classes to console_reader;
grant select (chapter_id, adjustment_rate_limit_per_hour, anomaly_threshold, created_at, updated_at, prediction_max_stake) on public.chapter_points_config to console_reader;
grant select (chapter_id, minutes_per_point, created_at, updated_at) on public.chapter_service_config to console_reader;
grant select (id, chapter_id, enabled, threshold, created_at, updated_at) on public.chapter_workflows to console_reader;
grant select (id, subscription_status, created_at, updated_at, directory_id, analytics_opt_out, past_due_since, last_stripe_webhook_at, legal_accepted_at, legal_policy_version, legal_accepted_by, needs_president, default_invite_role_id, theme_palette_engine_version, chat_background_message_id, kind, council_type, council_school_id, council_verified_at, council_verified_by, chat_background_holiday) on public.chapters to console_reader;
grant select (id, chapter_id, display_order, created_at, who_can_see, who_can_post) on public.chat_channel_categories to console_reader;
grant select (id, chapter_id, type, member_ids, category_id, is_read_only, created_at, archived_at, is_default, is_audit_log, background_message_id, display_locked, created_by, activity_excluded, display_order, who_can_see, who_can_post) on public.chat_channels to console_reader;
grant select (message_id, user_id, created_at, updated_at) on public.chat_form_responses to console_reader;
grant select (link_id, user_id, chapter_id, state, updated_at) on public.chat_link_member_states to console_reader;
grant select (message_id, chapter_id, channel_id, state, attempts, checked_at, created_at) on public.chat_link_previews to console_reader;
grant select (id, chapter_id, blocker_user_id, blocked_user_id, created_at) on public.chat_member_blocks to console_reader;
grant select (id, message_id, user_id, action_type, created_at) on public.chat_message_actions to console_reader;
grant select (id, message_id, channel_id, content_type, byte_size, width, height, created_at, duration_seconds) on public.chat_message_attachments to console_reader;
grant select (id, user_id, message_id, chapter_id, created_at) on public.chat_message_bookmarks to console_reader;
grant select (user_id, message_id, chapter_id, seen_at) on public.chat_message_important_seen to console_reader;
grant select (id, chapter_id, channel_id, message_id, thread_root_id, posted_by, posted_at, removed_at, removed_by, title_attempts, title_checked_at) on public.chat_message_links to console_reader;
grant select (id, user_id, message_id, chapter_id, remind_at, fired_at, created_at, updated_at) on public.chat_message_reminders to console_reader;
grant select (id, chapter_id, message_id, reporter_user_id, reported_sender_id, status, created_at, resolved_at, resolved_by, evidence_released_at, channel_id) on public.chat_message_reports to console_reader;
grant select (id, channel_id, sender_id, type, reply_to_id, is_pinned, pinned_at, edited_at, is_deleted, created_at, kind, deleted_at, mentions, thread_root_id, thread_reply_count, thread_last_reply_at, thread_recent_sender_ids, flagged_by, flagged_at, pinned_by) on public.chat_messages to console_reader;
grant select (id, channel_id, member_id, chapter_id, muted_by, created_at) on public.chat_mutes to console_reader;
grant select (id, user_id, chapter_id, scope, scope_id, scope_kind, level, updated_at) on public.chat_notification_preferences to console_reader;
grant select (message_id, dispatched_at) on public.chat_push_dispatches to console_reader;
grant select (message_id, pushed_at, notification_id) on public.chat_reaction_pushes to console_reader;
grant select (id, chapter_id, channel_id, user_id, member_id, send_at, status, attempts, lease_until, created_at, updated_at, reply_to_id, thread_root_id) on public.chat_scheduled_messages to console_reader;
grant select (user_id, chapter_id, channel_id, created_at) on public.chat_sidebar_pins to console_reader;
grant select (user_id, chapter_id, unread_only, hide_muted, created_at, updated_at) on public.chat_sidebar_preferences to console_reader;
grant select (thread_root_id, user_id, channel_id, state, last_read_at, created_at, updated_at) on public.chat_thread_follows to console_reader;
grant select (id, chapter_id, channel_id, day, created_at) on public.corpus_chat_windows to console_reader;
grant select (id, chapter_id, corpus_source_id, chunk_index, page_start, page_end, created_at, author_ids, anchor_id, anchor_at, message_count) on public.corpus_chunks to console_reader;
grant select (id, chapter_id, source_type, source_id, revision, indexed_revision, status, changed_by, attempts, next_attempt_at, source_at, decays, chunk_count, indexed_at, created_at, updated_at, left_out_count, left_out_author_ids) on public.corpus_sources to console_reader;
grant select (id, council_id, chapter_id, status, proposed_by, decided_by, decided_at, created_at) on public.council_chapters to console_reader;
grant select (id, council_id, actor_user_id, pnm_id, at) on public.council_pnm_access_log to console_reader;
grant select (council_id, opens_at, closes_at, bid_window_opens_at, bid_window_closes_at, status, pnm_retention_days, created_at, updated_at) on public.council_recruitment_seasons to console_reader;
grant select (id, chapter_id, user_id, linked_at) on public.discord_author_links to console_reader;
grant select (id, chapter_id, connected_by, created_at, updated_at) on public.discord_connections to console_reader;
grant select (id, import_id, target_channel_id, new_channel_is_read_only, message_count, imported_count, status, position, readable, private_in_discord, new_channel_type, new_channel_same_as_discord, discord_category_position, new_channel_category_id, read_only_in_discord) on public.discord_import_channels to console_reader;
grant select (import_id, category_id, created_at) on public.discord_import_created_categories to console_reader;
grant select (import_id, channel_id, created_at) on public.discord_import_created_channels to console_reader;
grant select (id, import_id, chapter_id, kind, part_index, content_type, byte_size, uploaded_at, created_at) on public.discord_import_files to console_reader;
grant select (id, chapter_id, created_by, status, consent_acknowledged_at, total_messages, imported_messages, lease_expires_at, attempt_count, cursor_part_index, cursor_message_index, cursor_part_message_count, parts_total, messages_skipped, attachments_imported, attachments_skipped, created_at, updated_at, completed_at, purged_at, source, cleared_at, messages_after, purged_messages) on public.discord_imports to console_reader;
grant select (id, chapter_id, created_by, expires_at, consumed_at, created_at, confirm_expires_at, confirmed_at) on public.discord_oauth_states to console_reader;
grant select (event_id, chapter_id, generated_by, generated_at) on public.event_agenda_suggestion_runs to console_reader;
grant select (id, chapter_id, event_id, kind, source_meeting_id, tabled_meeting_id, tabled_start_time, tabled_times, status, decided_by, decided_at, created_at) on public.event_agenda_suggestions to console_reader;
grant select (id, event_id, user_id, status, check_in_time, marked_by, created_at, checked_in_by, marked_at) on public.event_attendance to console_reader;
grant select (event_id, reported_by, chapter_id, accuracy_m, located_at, shown_at, expires_at) on public.event_check_in_screens to console_reader;
grant select (id, chapter_id, event_id, user_id, status, decided_by, decided_at, created_at, updated_at) on public.event_excuses to console_reader;
grant select (id, chapter_id, point_value, is_mandatory, position, created_at, updated_at) on public.event_types to console_reader;
grant select (id, chapter_id, start_time, end_time, point_value, is_mandatory, parent_event_id, created_at, others_invited, check_in_opens_minutes, created_by, event_type_id, start_date, end_date, is_tentative, calendar_only, required_user_ids, optional_user_ids, excluded_user_ids, agenda_revision, shows_in_channel_id) on public.events to console_reader;
grant select (id, chapter_id, user_id, amount, status, due_date, paid_at, created_at, last_payment_attempt_at, last_payment_failed_at) on public.financial_invoices to console_reader;
grant select (id, chapter_id, invoice_id, amount, type, created_at) on public.financial_transactions to console_reader;
grant select (id, user_id, provider, full_width, full_height, preview_width, preview_height, created_at) on public.gif_favorites to console_reader;
grant select (id, chapter_id, user_id, status, sync_due_at, sync_lease_until, last_synced_at, created_at) on public.google_calendar_connections to console_reader;
grant select (id, chapter_id, user_id, created_at, expires_at, consumed_at) on public.google_calendar_oauth_states to console_reader;
grant select (id, form_id, chapter_id, pnm_id, candidate_id, class_year, referrer_user_id, link_candidate_id, consent_version, withdraw_expires_at, consented_at, created_at) on public.interest_form_submissions to console_reader;
grant select (id, form_id, attempts, expires_at, closed_at, outcome, proof_expires_at, created_at) on public.interest_form_verifications to console_reader;
grant select (id, chapter_id, expires_at, created_by, used_at, created_at, revoked_at, reusable, role_id) on public.invites to console_reader;
grant select (meeting_id, chapter_id, channel_id, message_id, sent_by, created_at) on public.meeting_action_item_messages to console_reader;
grant select (meeting_id, chapter_id, task_id, task_group_id, created_by, created_at) on public.meeting_action_item_tasks to console_reader;
grant select (id, user_id, chapter_id, meeting_id, day, remind_at, created_at, updated_at) on public.meeting_date_reminders to console_reader;
grant select (meeting_id, chapter_id, request_id, run_id, requested_by, meeting_date, base_updated_at, status, failure_code, requested_at, finished_at, recording_uploaded_by, source_user_ids) on public.meeting_drafts to console_reader;
grant select (meeting_id, chapter_id, user_id, started_at, seen_at) on public.meeting_live_recordings to console_reader;
grant select (meeting_id, chapter_id, upload_id, mime_type, size_bytes, uploaded_by, uploaded_at) on public.meeting_minutes_files to console_reader;
grant select (meeting_id, chapter_id, pinged_at) on public.meeting_minutes_request_pings to console_reader;
grant select (meeting_id, chapter_id, user_id, created_at, announced_at) on public.meeting_minutes_requests to console_reader;
grant select (id, chapter_id, meeting_id, source_event_id, state, event_id, expires_at, ai_suggestion_id, created_by, created_at) on public.meeting_next_agenda_items to console_reader;
grant select (event_id, chapter_id, marked_by, created_at) on public.meeting_no_minutes to console_reader;
grant select (meeting_id, chapter_id, user_id, added_by, created_at, updated_at) on public.meeting_notes to console_reader;
grant select (meeting_id, chapter_id, upload_id, uploaded_by, mime_type, size_bytes, duration_seconds, notice_confirmed_at, attendees_notified_at, status, failure_code, run_id, speaker_count, created_at, finished_at) on public.meeting_recordings to console_reader;
grant select (chapter_id, updated_by, updated_at) on public.meeting_templates to console_reader;
grant select (id, chapter_id, event_id, event_start_time, meeting_type, status, created_by, updated_by, posted_by, posted_at, created_at, updated_at) on public.meetings to console_reader;
grant select (user_id, app, platform, version, build, last_seen_on) on public.member_app_seen to console_reader;
grant select (id, chapter_id, member_id, field_id, created_at, updated_at) on public.member_custom_field_values to console_reader;
grant select (user_id, chapter_id, enabled, quiet_until, updated_at) on public.member_nudge_settings to console_reader;
grant select (id, chapter_id, user_id, kind, task_id, status, seen_at, created_at, expires_at, closed_at) on public.member_nudges to console_reader;
grant select (id, user_id, chapter_id, role_ids, has_completed_onboarding, created_at, updated_at, custom_role_ids, pledge_class_id, order_number, joined_via_invite_id, chat_timeout_until, chat_timeout_by, extension_requests_blocked_at, extension_requests_restored_at, fraternal_position) on public.members to console_reader;
grant select (id, message_id, user_id, created_at) on public.message_reactions to console_reader;
grant select (user_id, switched_on, added_at, switched_at, notice_seen_at) on public.new_frapp_preview to console_reader;
grant select (id, user_id, chapter_id, category, is_enabled, updated_at) on public.notification_preferences to console_reader;
grant select (id, chapter_id, user_id, read_at, created_at, chat_message_id) on public.notifications to console_reader;
grant select (id, chapter_id, created_by, due_date, due_at, point_reward, proof_kind, scope, scope_id, scope_user_ids, status, claimed_task_id, claimed_by, claimed_at, created_at, updated_at, meeting_id) on public.open_tasks to console_reader;
grant select (id, album_id, chapter_id, added_by, chat_attachment_id, width, height, created_at) on public.photo_album_photos to console_reader;
grant select (id, chapter_id, cover_photo_id, created_by, created_at, updated_at, channel_id, follows_channel, channel_deleted_at) on public.photo_albums to console_reader;
grant select (id, pnm_id, council_id, status, created_at) on public.pnm_council_registrations to console_reader;
grant select (council_id, pnm_a, pnm_b, dismissed_by, created_at) on public.pnm_duplicate_dismissals to console_reader;
grant select (id, pnm_id, chapter_id, registration_id, source, created_at, withdrawn_at) on public.pnm_interests to console_reader;
grant select (id, council_id, survivor_id, loser_id, actor_user_id, at) on public.pnm_merges to console_reader;
grant select (id, school_id, user_id, class_year, merged_into_id, created_at, updated_at) on public.pnms to console_reader;
grant select (id, chapter_id, user_id, amount, category, created_at, channel_id) on public.point_transactions to console_reader;
grant select (id, message_id, user_id, option_index, created_at) on public.poll_votes to console_reader;
grant select (id, market_id, chapter_id, position) on public.prediction_answers to console_reader;
grant select (id, chapter_id, channel_id, message_id, created_by, settler_id, named_member_id, closes_at, status, winning_answer_id, known_at, settled_by, settled_at, question_window_ends_at, payout_round, paid_at, voided_by, voided_at, client_message_id, created_at, updated_at) on public.prediction_markets to console_reader;
grant select (id, chapter_id, market_id, user_id, resolved_at, created_at) on public.prediction_questions to console_reader;
grant select (id, chapter_id, market_id, answer_id, user_id, amount, point_transaction_id, client_message_id, created_at) on public.prediction_stakes to console_reader;
grant select (id, user_id, created_at, last_registered_at, notifications_enabled, draws_chat_pushes) on public.push_tokens to console_reader;
grant select (id, chapter_id, position, permissions, created_at, updated_at, mentionable) on public.role_tiers to console_reader;
grant select (id, chapter_id, permissions, is_system, display_order, created_at, mentionable, tier_id, self_assignable) on public.roles to console_reader;
grant select (candidate_id, chapter_id, created_at) on public.rush_bid_confirmations to console_reader;
grant select (id, candidate_id, chapter_id, logged_by, kind, contacted_on, created_at) on public.rush_candidate_contacts to console_reader;
grant select (id, candidate_id, chapter_id, author_id, created_at, updated_at) on public.rush_candidate_notes to console_reader;
grant select (candidate_id, chapter_id, rater_id, rating, created_at, updated_at) on public.rush_candidate_ratings to console_reader;
grant select (candidate_id, tag_id, chapter_id, created_at) on public.rush_candidate_tags to console_reader;
grant select (id, candidate_id, chapter_id, voter_id, created_at) on public.rush_candidate_votes to console_reader;
grant select (id, chapter_id, user_id, stage, bid_status, created_by, created_at, owner_id, last_contact_on, last_contact_by, follow_up_on, follow_up_user_id, bid_state, bid_extended_at, bid_extended_by, bid_expires_at, bid_acceptance_recorded_at, bid_acceptance_recorded_by, bid_answered_at, bid_answered_by, bid_invite_sent, pnm_id) on public.rush_candidates to console_reader;
grant select (chapter_id, stale_days, updated_at, new_member_role_id, card_channel_id, bid_expiry_days, contacts_role_id) on public.rush_settings to console_reader;
grant select (id, chapter_id, category, position, hidden, created_at, updated_at) on public.rush_stages to console_reader;
grant select (id, chapter_id, created_at) on public.rush_tags to console_reader;
grant select (id, chapter_id, entity_type, entity_id, due_date, dispatched_at) on public.scheduled_notification_dispatches to console_reader;
grant select (id, school_id, chapter_id, is_primary, status, proposed_by, confirmed_by, confirmed_at, created_at, ended_at) on public.school_chapters to console_reader;
grant select (id, school_id, include_subdomains, status, verified_by, verified_at, created_at) on public.school_email_domains to console_reader;
grant select (id, user_id, school_id, attempts, expires_at, closed_at, outcome, created_at) on public.school_email_verifications to console_reader;
grant select (id, school_id, user_id, status, verified_at, directory_visibility, left_at, created_at) on public.school_members to console_reader;
grant select (school_id, retired_at, created_at) on public.school_slugs to console_reader;
grant select (id, status, created_by, created_at, updated_at) on public.schools to console_reader;
grant select (id, chapter_id, start_date, end_date, created_at) on public.semester_archives to console_reader;
grant select (id, chapter_id, user_id, date, duration_minutes, status, reviewed_by, points_awarded, created_at, awarded_points) on public.service_entries to console_reader;
grant select (platform, build, version, runtime, installable_at) on public.staging_app_builds to console_reader;
grant select (id, runtime, updated_at) on public.staging_app_runtime to console_reader;
grant select (event_type, status, attempts, claimed_at, processed_at, created_at) on public.stripe_webhook_events to console_reader;
grant select (id, chapter_id, is_active, minutes_per_point, points_per_interval, min_session_minutes, created_at, pause_grace_minutes) on public.study_geofences to console_reader;
grant select (id, chapter_id, user_id, geofence_id, status, start_time, end_time, last_heartbeat_at, total_foreground_minutes, points_awarded, created_at, paused_at, location_reject_streak) on public.study_sessions to console_reader;
grant select (id, chapter_id, task_id, requester_id, from_due_date, from_due_at, to_due_date, to_due_at, status, auto_approved, decided_by, decided_at, created_at) on public.task_extension_requests to console_reader;
grant select (id, chapter_id, created_by, created_at, target_id) on public.task_groups to console_reader;
grant select (id, task_id, chapter_id, kind, position, created_by, created_at) on public.task_photos to console_reader;
grant select (id, chapter_id, task_id, sender_id, assignee_id, message_id, group_id, created_at) on public.task_reminders to console_reader;
grant select (id, chapter_id, created_by, assignee_id, point_reward, proof_kind, due_time, first_due_date, next_due_date, latest_due_at, made_count, ended_at, created_at, fixed_deadline) on public.task_series to console_reader;
grant select (id, task_id, chapter_id, position, done_at, created_at) on public.task_subtasks to console_reader;
grant select (id, chapter_id, assignee_id, created_by, due_date, status, point_reward, points_awarded, completed_at, confirmed_at, created_at, sent_back_at, due_at, proof_kind, series_id, occurrence_date, group_id, meeting_id, completed_by, fixed_deadline, reminder_count) on public.tasks to console_reader;
grant select (chapter_id, retired_at, created_at) on public.tenant_slugs to console_reader;
grant select (user_id, sheet_version, accepted, answered_at) on public.user_ai_consents to console_reader;
grant select (id, user_id, quiet_hours_start, quiet_hours_end, updated_at, status, status_expires_at, custom_status_expires_at, read_receipts, autoplay_gifs, desktop_app_windows, desktop_app_mac, desktop_app_version, desktop_app_seen_at) on public.user_settings to console_reader;
grant select (id, supabase_auth_id, graduation_year, created_at, updated_at, active_chapter_id, deleted_at, legal_accepted_at, legal_policy_version, whats_new_seen_version) on public.users to console_reader;
grant select (id, site_version, confirmation_sent_at, created_at, updated_at) on public.waitlist_signups to console_reader;
