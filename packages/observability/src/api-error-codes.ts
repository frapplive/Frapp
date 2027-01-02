/**
 * The API's machine error codes (`code` in the error body, contract in
 * `spec/architecture/README.md` § Error responses), split by what a client
 * reporting one has learned (#4096). The query-error reporter
 * (`query-errors.ts`) reads this list, so it is the one place web and mobile
 * agree on which failed request is a bug.
 *
 * **Client-contract** codes are ones a correct client, in a chapter whose
 * data is consistent, never sees. One reaching a client means the client sent
 * a request the API's contract rules out (no chapter context, a body its DTO
 * refuses), or the chapter's own rows are broken. Either way it is a bug, so
 * the reporter sends it at `error` level, which the production alert rule and
 * Beta Watch both act on.
 *
 * **Member-caused** codes are the API refusing something a member did or a
 * state the chapter is in: a module turned off, a lapsed subscription, a
 * chapter they left, a form missing its receipt, a cursor whose message was
 * deleted. A correct client meets these in normal use, so the reporter
 * leaves a 4xx carrying one out of Sentry altogether: the screen words it,
 * and there is nothing to fix. The exception is a code that also says the
 * server's setup is wrong (`STILL_REPORTED` below), which stays at `warning`. Usage questions about them belong in
 * analytics, not error tracking.
 *
 * A code in neither list is reported at `warning`, the level its status
 * class gets. The API's
 * `api-error-codes.spec.ts` fails when a code the API throws is missing from
 * both, so a new code is classified on purpose, never by default. Codes on a
 * 5xx (`DEGRADED`) are not listed: a 5xx is reported as a server fault
 * whatever its code.
 */
export const CLIENT_CONTRACT_ERROR_CODES = [
  // The chapter guard: no `active_chapter_id` claim, no `x-chapter-id`
  // header, and more than one chapter to choose from. A client that has a
  // chapter selected always sends it (#4094).
  "chapter.context.required",
  // The global `ValidationPipe`: a body, query or path DTO the API refuses.
  // The shared Zod schemas validate a form before it is sent, so one of
  // these is a client sending what its own validation should have stopped,
  // or contract drift between a shipped build and the API.
  "request.validation_failed",
  // The roll call (#6288) never offers an officer their own row's tick: the
  // host checks themselves in from the check-in card.
  "attendance.roll_call.self",
  // Take attendance (#6449) never offers Excused on the organizer's own row
  // to a creator without `events:update`: an officer decides that.
  "attendance.mark.own_excused",
  // Nor Excused at all to whoever takes a study event's attendance only
  // because they manage study hours (#8758).
  "attendance.mark.excused_not_yours",
  // A chapter's role or tier write holding a `council:` key (#5933,
  // `school-layer.md` § 4.2 rule 3). A chapter's catalog never offers one,
  // so only a client sending a string it typed itself meets it.
  "roles.permission.reserved",
  // A reason sent with a thumbs up on an Ask answer (#4902), which
  // neither app sends.
  "ai.ask.feedback.reason_needs_down",
  // An invite with no role named, no default invite role configured, and no
  // seeded Everyone role (once Member): the chapter's rows are missing what every chapter is
  // created with.
  "invite.role_unresolved",
  // An invite's other roles (#8315): Everyone, a base role or the invite's own
  // role named beside it, or more than the cap. The pickers
  // (`useInviteRoleChoices().extras`) offer none of those and cap the count.
  "invite.extra_role_invalid",
  "invite.extra_roles_too_many",
  // A config PATCH switching off an always-on module. Chapter settings draws
  // those locked and never sends it (#4073).
  "chapter.config.module_always_on",
  // Renaming the Everyone role or putting it in a tier, or moving the Actives
  // role out of its tier (2026-11-21). Their role pages draw both locked and
  // never send a change.
  "role.everyone_fixed",
  // A member's roles saved with two base roles (New Member, Actives, Alumni)
  // and neither newly added. Both apps settle the list with `rolesAfterSave`
  // first, which keeps one.
  "role.base_conflict",
  // Changes for one kind of suggestion sent to accept another kind. The
  // review screen sends a suggestion's edits under its own kind (#4309).
  "ai.suggestion.edits_kind",
  // Minutes typed Standards (#4312). No minutes screen offers the type, so
  // only a client that skipped its own type list sends it.
  "meeting.standards_refused",
  // A recording upload without the officer's "the room was told" (#712).
  // The upload step can't be submitted without it.
  "meeting.recording_notice_required",
  // Make an action item a task (#6062) on minutes not posted, or on an item
  // of only punctuation: the row never offers either.
  "meeting.action_item.not_posted",
  "meeting.action_item.empty",
  // An action item saved for more than one of a member, several members and
  // everyone invited (#6449): the draft's pickers set one.
  "meeting.action_item.who",
  // Blocking yourself or Frapp on the suggestions board (#8869): neither one's
  // menu offers it.
  "suggestion.block_refused",
] as const;

export const MEMBER_CAUSED_ERROR_CODES = [
  "chapter.context.invalid",
  // A chapter-config URL (`/chapters/:id/config`) naming another chapter than
  // the request's: a settings page left open across a chapter switch. The
  // chapter guard no longer throws it for a header that differs from the
  // token's claim (#5918).
  "chapter.context.mismatch",
  // A tenant slug the caller can't open (#5918): unknown, or another
  // tenant's, as an old link to a chapter they left would be.
  "tenant.not_found",
  // Starting a chapter (#6562, #8873): a listed chapter somebody opened since
  // the search answered, or one another try is still setting up. The second is
  // a 503, so its status reports it as a server fault.
  "chapter.already_on_frapp",
  "chapter.still_opening",
  // Starting a council (#5933): the school already has one of that type, or
  // the founder hasn't verified a school email there.
  "council.type_taken",
  "council.school_unverified",
  "council.title_taken",
  // The Frapp team's check of a council (#8756): an email's link a newer
  // email replaced, someone in the council answering for it, an answer
  // someone else gave first, or a school left with no address to check.
  "council_review.link_gone",
  "council_review.own_council",
  "council_review.decided",
  "council_review.no_school_email",
  // Matching a council's job (#8921) to a role deleted since the list loaded.
  "council_officer.role",
  // Asking to join a council (#8757): one that isn't at the caller's school, or
  // an ask another officer answered first.
  "join_request.council_not_found",
  "join_request.gone",
  // Affiliations and PNM records (#5974): a link step the other side or a
  // race already took, a chapter whose school isn't confirmed, a council
  // with no recruitment, a season or record that isn't there (or isn't
  // this council's), or a merge the database refuses.
  "affiliation.no_shared_school",
  "affiliation.exists",
  "affiliation.invalid_transition",
  "affiliation.not_found",
  "affiliation.school_unverified",
  "council.recruitment_off",
  "council.season_not_found",
  "council.season_exists",
  "pnm.not_found",
  "pnm.already_merged",
  "pnm.two_accounts",
  "chapter.module.disabled",
  // The waitlist's details step (#7520) sent with a token no sign-up holds:
  // a /joined page opened from an old link, or after the row was removed on
  // request. The page tells the visitor to join again.
  "waitlist.details.invalid",
  "chapter.subscription.required",
  "chapter.subscription.canceled",
  "chapter.subscription.write_locked",
  // The officer picked a birthday post channel another officer archived or
  // made private meanwhile (#4959).
  "chapter.config.invalid_birthday_channel",
  // The officer picked a role another officer deleted meanwhile.
  "chapter.config.invalid_default_invite_role",
  // The officer picked a default invite role they can't invite into
  // themselves (#1830): the President's, or one ranked at or above them, as
  // a picker loaded before a demotion can still offer.
  "chapter.config.default_invite_role_president",
  "chapter.config.default_invite_role_out_of_reach",
  // An invite named a role the chapter no longer has, renamed or deleted
  // while the invite dialog was open (#1830).
  "invite.role_unknown",
  // A joiner opened an invite whose role its sender can no longer give: a
  // President invite minted before the rule, or a sender demoted since
  // (#1830).
  "invite.role_out_of_reach",
  // Two officers making a chapter link for the same role at the same
  // moment (#3353, #5633).
  "invite.chapter_link_conflict",
  // Ask for a new link on an invite that still works (another tab saw it
  // revived), or from someone already in its chapter (#5625). The card
  // refetches and shows the live link or the chapter.
  "invite.still_live",
  "invite.already_member",
  // The join stopped to ask whether the person is already in the chapter
  // under another account (#5775); the card shows "Already a member?".
  "invite.possible_existing_member",
  // An officer named a role or tier so it reads as @everyone (#4191) or
  // @here, or is or opens on @Frapp (#4858).
  "role.everyone_name",
  // A tier reorder that would lift New members or Alumni above Everyone
  // (#4548). The Roles page lets an officer drag tiers freely.
  "role_tier.below_everyone",
  // The New Member or Alumni role moved into a tier above Everyone's
  // (#4548). A role page's tier picker offers every tier below the officer.
  "role.below_everyone",
  // Self-assignable roles (#4958). Marking a role members can't safely pick
  // (keyed, in a tier, holding a real permission, or leaving its holders
  // out of something, #8816), or editing a picked
  // role so it would be; the Roles page explains and lets the officer try.
  "role.self_assignable_keyed",
  "role.self_assignable_tiered",
  "role.self_assignable_permissions",
  "role.self_assignable_leaves_out",
  // Joining or leaving a role an officer unmarked or changed since the
  // picker loaded it.
  "role.not_self_assignable",
  // Giving or taking a role the rank rules refuse (#5730): the role or the
  // member ranks at or above the officer, or the role carries a permission
  // the officer lacks. The "+ Add" list disables those it can see; a list
  // loaded before a role or tier change can still offer one.
  "role.assign_out_of_reach",
  "role.assign_permission_not_held",
  "chat.since_not_found",
  // A send, reaction or other channel write while an officer has the member
  // timed out (#6006). A state the member is in, which the composer answers
  // with its "You're timed out until …" banner.
  "chat.timed_out",
  // The same in the one channel an officer muted the member in (#6334),
  // answered with its "You're muted in #…" banner.
  "chat.muted",
  // The same in the conversations between chapters, where Frapp's team
  // stopped someone from writing.
  "chat.shared_stopped",
  // Someone at another chapter who isn't there to read any more, and what goes
  // through before they first write back.
  "chat.shared_closed",
  "chat.shared_text_only",
  "chat.shared_wait",
  // Starting one, refused for the sender's own chapter, age in it or count.
  "chat.shared_unchecked",
  "chat.shared_too_new",
  "chat.shared_daily_limit",
  "chat.shared_group_daily_limit",
  // Asking first: someone an older app can't ask, someone asked already, and
  // the sender's own counts.
  "chat.shared_ask_first",
  "chat.shared_already_asked",
  "chat.shared_request_daily_limit",
  "chat.shared_request_weekly_limit",
  "chat.shared_request_chapter_limit",
  // An AI route on a server with no AI provider configured (#4310, and
  // `AiEnabledGuard`). A state the deployment is in, and how a
  // client learns to hide its AI entry points.
  "ai.not_available",
  // AI consent (#4308). The chapter has not turned the feature on, or the
  // member has not said yes on the AI sheet: states a member is in, which
  // the client answers with the sheet or by hiding the entry point.
  "ai.chapter_off",
  "ai.consent.required",
  // The AI sheet changed between being shown and being answered.
  "ai.consent.stale_sheet",
  // A member who is not the president tried an AI switch, as when the
  // presidency changed hands in another tab.
  "ai.settings.president_only",
  "legal.acceptance_required",
  "service_entry.receipt_required",
  // A task marked done without the proof its kind asks for (#4565, #4635).
  "task.proof_required",
  // A sent-back task marked done again with nothing new (#4635).
  "task.resubmit_needs_change",
  // A nudge (#8003) on a task finished, unassigned or handed to the caller
  // since the list loaded, or one someone else nudged in the last day: the
  // button greys out once the list catches up.
  "task.not_nudgeable",
  "task.already_nudged",
  // The bounty board (#9507): a bounty taken down or past its last day since
  // the board loaded, its places filled or the member's times used up, a
  // claim another key holder decided first, a proof missing the prospect the
  // bounty asks for, a sent-back claim turned in again unchanged, and a step
  // the board offered before the bounty changed shape.
  "rush_bounty.ended",
  "rush_bounty.full",
  "rush_bounty.limit_reached",
  "rush_bounty.claim_moved",
  "rush_bounty.needs_prospect",
  "rush_bounty.resubmit_needs_change",
  "rush_bounty.wrong_step",
  // AI suggestions (#4309): one another officer decided first, one that
  // expired or whose source went away, a caller whose permission or access
  // changed since the list loaded, and a task accepted before its owner or
  // day was picked.
  "ai.suggestion.not_found",
  "ai.suggestion.forbidden",
  "ai.suggestion.expired",
  "ai.suggestion.decided",
  "ai.suggestion.accepting",
  "ai.suggestion.incomplete",
  // Ask's change card met an event someone else changed since (#7997).
  "ai.suggestion.stale",
  // Make an action item a task (#6062): the minutes were edited since they
  // were read, or another officer made it a task at the same moment.
  "meeting.action_item.changed",
  "meeting.action_item.already_task",
  // Add to next meeting's agenda (#5790) on a suggestion that isn't a task
  // from minutes (only an old or hand-made request), or from minutes whose
  // meeting was deleted since (the menu offers it; the refusal says why).
  "ai.suggestion.not_handled_here",
  // The acting agent (#718): a member without `ai:act`, a points proposal
  // for more members than the chapter's hourly limit leaves, and one whose
  // members have all left the chapter.
  "ai.act.forbidden",
  "ai.suggestion.points.over_limit",
  "ai.suggestion.points.no_members",
  // A points proposal whose Confirm landed for some members and failed for
  // the rest. It is a 503, so its status reports it as a server fault
  // whatever this list says; it is here because every dotted code is listed.
  "ai.suggestion.points.partial",
  // A retryable AI provider failure: 503, listed only because every dotted code is.
  "ai.provider.unavailable",
  // Two officers started minutes for one event at once, or one saved over
  // the other's newer version (#4312).
  "meeting.already_started",
  "meeting.stale",
  // Readers sent for minutes posted meanwhile: once posted, they are changed
  // on the minutes' Documents row (#7890).
  "meeting.readers_on_row",
  // A draft from notes asked for on minutes that were posted meanwhile.
  "meeting.draft_posted",
  // "Use the draft" on a draft that is no longer waiting.
  "meeting.draft_not_waiting",
  // Several note-takers (#4935): adding a member the meeting's event doesn't
  // invite, notes and a transcript too long together for one draft, and
  // linking an event to minutes that already have theirs.
  "meeting.not_in_audience",
  "meeting.notes_too_long",
  "meeting.event_linked",
  // Linking a meeting to minutes started without one (#8302): the new
  // meeting's invite leaves the member's own roles off, or Undo pressed
  // after its two minutes.
  "meeting.link_leaves_you_out",
  "meeting.link_settled",
  // Undo pressed on deleted minutes after its two minutes.
  "meeting.delete_settled",
  // Posting minutes started with no meeting before one is linked (Paul,
  // 2026-11-20). Current clients hold Post until then; an older phone build
  // that can open such minutes doesn't.
  "meeting.no_event",
  // An agenda change other than a check-off once the meeting has started
  // (Paul, 2026-11-20): a page opened before the start and saved after.
  "event.agenda_locked",
  // An agenda save made from a copy another officer's save has changed
  // since (#6483). The editor re-reads, re-applies and saves again on its
  // own, so this reaches a person only when that retry is refused too.
  "event.agenda_stale",
  // An item added to, or taken off, the agenda of a meeting that has ended
  // (#7689): a page or a chat left open past the end.
  "event.agenda_over",
  // An edit or delete from a member who isn't an officer for it (Paul,
  // 2026-12-16): a screen read before their role changed or before an
  // officer gave their event points, or an event someone else made.
  "event.edit_not_yours",
  "event.delete_not_yours",
  "event.requirements_officers_only",
  "event.officer_settings_locked",
  "event.delete_officers_only",
  "event.shows_in_officers_only",
  // The same, once someone was marked for study hours there (#8758).
  "event.study_hours_locked",
  "event.delete_study_hours_locked",
  // Asking for minutes (#5471): they were posted meanwhile, or the meeting
  // hasn't ended yet. The third is a 503 (the reminder couldn't be sent and
  // nothing was recorded), so its status reports it as a server fault.
  "meeting.already_posted",
  "meeting.not_over",
  "meeting.request_not_sent",
  // A recording Frapp doesn't take (#712): the wrong kind of file, too
  // large, too short or too long. The upload step checks first, but the
  // server's limits follow the provider it is set up with.
  "meeting.recording_format",
  "meeting.recording_too_large",
  "meeting.recording_too_short",
  "meeting.recording_too_long",
  // No transcription provider is set up on this server.
  "meeting.recording_unavailable",
  // The AI limit leaves no room to write it out (#8890): the device keeps it.
  "meeting.recording_limit",
  // The upload was replaced or removed from another tab, or its file never
  // reached storage.
  "meeting.recording_replaced",
  "meeting.recording_incomplete",
  // Confirmed again after the server had already given up on it.
  "meeting.recording_ended",
  // Report this (#4315): the draft or suggestion is gone or out of the
  // member's sight since the button was drawn, the answer is past its 7 days,
  // or its receipt no longer opens (a rotated key, another member's answer).
  "ai.report.not_found",
  "ai.report.too_old",
  "ai.report.receipt_invalid",
  // A thumbs or a tap on an Ask answer (#4902) whose trace is gone: past its
  // 90 days, or the member answered No on the AI sheet since it was drawn.
  "ai.ask.feedback.not_found",
  // An Ask History chat (#7363) that is gone: deleted on another device,
  // past its 90 days, or the member answered No on the AI sheet.
  "ai.ask.conversation.not_found",
  // A check-in before the doors open or after they close, and a second scan
  // of one already counted.
  "attendance.check_in.window_closed",
  "attendance.already_checked_in",
  // The roll call (#6288): a tick before check-in opens (a clock that ran
  // ahead), a member whose roles changed since the roster was read, and an
  // untick after check-in closed or of a row another officer has changed.
  "attendance.roll_call.not_open",
  "attendance.roll_call.has_row",
  "attendance.roll_call.not_invited",
  "attendance.roll_call.closed",
  "attendance.roll_call.not_undoable",
  // Take attendance (#6449): a member whose permission, or whose event,
  // changed since the page was read; a Here or Late before check-in opens (a
  // clock that ran ahead); and a mark on someone whose roles changed since
  // the list was read.
  "attendance.organizer_only",
  "attendance.mark.not_open",
  "attendance.mark.not_invited",
  // A creator without `events:update` changing an ABSENT someone else set
  // since the list was read; the message says who can.
  "attendance.mark.absent_by_officer",
  // A check-in, code screen or hand mark on an event that takes no
  // attendance (#6098): one on the calendar only, or one whose time isn't
  // set yet. The member did nothing wrong; the event says why.
  "attendance.calendar_only",
  "attendance.time_tbd",
  // The suggestions board (#8869): one merged, removed or hidden by a block
  // since the list was read, the day's posts all used, a team member taken
  // off the team while the page was open, and a merge into one that was
  // itself merged meanwhile.
  "suggestion.not_found",
  "suggestion.daily_limit",
  "suggestion.team_only",
  "suggestion.merge_refused",
  // The page of messages reported between chapters, opened by someone who
  // isn't on Frapp's team, or was taken off it.
  "frapp.team_only",
  // A picked Drive folder with files in it (#5583): Google lets a picker
  // sign-in share only the folder, not what's inside, so the officer shares
  // it with Frapp's address in Drive and the panel connects once they have.
  "google_drive.share_by_hand",
  // Turning on "Access in Drive follows Frapp" (#6598): Frapp is still a
  // Viewer on the folder, the folder is in a shared drive, where access works
  // another way, or the list of who loses access has changed since it was
  // drawn. The screen says the first two and draws the new list for the last.
  "google_drive.make_editor",
  "google_drive.shared_drive",
  "google_drive.access_changed",
  // A Chapter Files document opened, renamed, moved, pinned, starred or
  // deleted after someone removed it, or hid it from this member, since the
  // row was drawn (#7165). The screen says the file is gone.
  "document.not_found",
  // A Chapter Files folder that isn't there or this member can't see: one
  // removed or hidden by an officer since the screen drew it (#7200).
  "document.folder_not_found",
] as const;

export type ClientContractErrorCode =
  (typeof CLIENT_CONTRACT_ERROR_CODES)[number];

const CLIENT_CONTRACT: ReadonlySet<string> = new Set(
  CLIENT_CONTRACT_ERROR_CODES,
);

type MemberCausedErrorCode = (typeof MEMBER_CAUSED_ERROR_CODES)[number];

const MEMBER_CAUSED: ReadonlySet<string> = new Set(MEMBER_CAUSED_ERROR_CODES);

/**
 * Member-caused codes that still say something is wrong with the server's
 * setup, so the reporter keeps them (at `warning`) even though a member is
 * the one who meets them.
 */
const STILL_REPORTED: ReadonlySet<string> = new Set([
  // No transcription provider set up: on production, a missing credential.
  "meeting.recording_unavailable",
]);

/**
 * Whether the reporter leaves a 4xx with this code out of Sentry: a refusal a
 * member meets in normal use, which the screen words and nobody needs to fix.
 */
export function isUnreportedRefusalCode(
  code: string | null | undefined,
): boolean {
  return isMemberCausedErrorCode(code) && !STILL_REPORTED.has(code);
}

/** Whether `code` is a refusal a member meets in normal use. */
function isMemberCausedErrorCode(
  code: string | null | undefined,
): code is MemberCausedErrorCode {
  return typeof code === "string" && MEMBER_CAUSED.has(code);
}

/** Whether `code` is one a correct client never sees: a bug when it does. */
export function isClientContractErrorCode(
  code: string | null | undefined,
): code is ClientContractErrorCode {
  return typeof code === "string" && CLIENT_CONTRACT.has(code);
}
