import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ParseUUIDPipe, RequestMethod } from '@nestjs/common';
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
  ROUTE_ARGS_METADATA,
} from '@nestjs/common/constants';
import { RouteParamtypes } from '@nestjs/common/enums/route-paramtypes.enum';
import {
  PERMISSIONS_ANY_KEY,
  PERMISSIONS_KEY,
} from '../decorators/permissions.decorator';
import {
  CurrentChapterId,
  CurrentEnabledModules,
  CurrentMember,
} from '../decorators/current-user.decorator';
import { SystemPermissions } from '#domain/constants/permissions';

/**
 * Who can reach every API route, read off the decorators of every controller
 * in this directory.
 *
 * A route's access is its guard chain plus the permissions it declares, and
 * nothing else checks that a new route got either right: a handler added
 * without `@UseGuards`, or added to a controller whose class-level guards it
 * then overrides, compiles, passes its own unit spec (which calls the method
 * directly) and ships open. So every route has to land in one of three tiers:
 *
 * - **Chapter-scoped** (`SupabaseAuthGuard` → `ChapterGuard` →
 *   `PermissionsGuard`, in that order): the default, with at least one
 *   permission declared. `PermissionsGuard` lets everyone through when a
 *   route declares none, so a chapter route with the guard and no permission
 *   reads as protected and isn't.
 * - **Membership only** (`SupabaseAuthGuard` → `ChapterGuard`, no
 *   `PermissionsGuard`): any member of the chapter. Listed below with why.
 * - **User-scoped** (`SupabaseAuthGuard`, no `ChapterGuard`) and **public**
 *   (no `SupabaseAuthGuard`): listed below with why.
 * - **School-scoped** (`SupabaseAuthGuard` → `SchoolGuard`, never with
 *   `ChapterGuard`): a campus page's routes, served to the school's live
 *   members only (#5929). Listed below with why.
 *
 * A new route in a listed tier is a line here, which is the point: it is a
 * decision someone wrote down, in the diff a reviewer reads.
 */

type Handler = (...args: unknown[]) => unknown;
type GuardRef = { name: string };

interface Route {
  /** `Controller.handler`, the ledger key. */
  key: string;
  verb: string;
  guards: string[];
  permissions: string[];
  /** Route-argument factories the handler's parameters use. */
  argFactories: unknown[];
  /** The handler's `@Param('<name>', ...pipes)` path params. */
  params: { name: string; pipes: unknown[] }[];
}

/** Routes that answer without a signed-in user. */
const PUBLIC_ROUTES: Record<string, string> = {
  'McpController.serve':
    "A member's own AI app calls it (#8039); McpAuthGuard takes only a connected app's token, never a member's.",
  'McpController.metadata':
    'Says where an AI app signs a member in; read before there is a token.',
  'HealthController.check':
    'Render and CI health probe; reports dependency status, no data.',
  'HealthController.ready':
    'Readiness probe; same as check, reused for seconds rather than a minute.',
  'ClientPolicyController.get':
    'Minimum app version, read before sign-in so an outdated build can be told to update.',
  'WebhookController.handleStripeWebhook':
    'Stripe calls it; the Stripe signature is verified in the handler.',
  'DiscordCallbackController.callback':
    "Discord's OAuth redirect; the single-use state row binds it to the member who started it.",
  'CalendarFeedFetchController.fetch':
    "A calendar app fetches a member's .ics feed; the 256-bit token in the query is the credential, checked in the service.",
  'DesktopDownloadController.download':
    'The link a person follows to install the desktop app (#6423), opened from a browser with no session; it redirects to a time-limited link for the newest installer, the file anyone may download.',
  'DesktopDownloadController.list':
    "What the web app's Get the desktop app bar reads (#6423); it says only which version's installer is out for each kind of computer.",
  'DesktopUpdateController.file':
    "The desktop app's updater asks before anyone signs in (#4843); it redirects to a time-limited link for a release file, the installer anyone may download, and only for the file names a release publishes.",
  'GoogleCalendarCallbackController.callback':
    "Google's OAuth redirect; connects nothing, only sends the browser back to where the sign-in started, whose signed-in member finishes it.",
  'InviteDetailsController.details':
    'The card an invite link opens on, before anyone signs in (#5625); the unguessable invite token in the body is the credential, and it shows only the chapter, sender, role and whether the link works.',
  'InviteDetailsController.funnelStep':
    "A step of the invite card's funnel (#5663), before anyone signs in; the invite token in the body proves the chapter whose analytics opt-out applies, and the route returns nothing.",
  'PublicInterestFormController.get':
    "A chapter's interest form at /f/<form-slug> (#5977); the slug names one form, and it answers only the form's public fields.",
  'PublicInterestFormController.startCode':
    "Sends the form's one-time code before anything else shows (#5977); ceilings per address and per IP in start_interest_form_code.",
  'PublicInterestFormController.verify':
    "Checks the form code (#5977); a match answers a proof and the address's own last details, nothing else.",
  'PublicInterestFormController.submit':
    'Submits the form (#5977); the single-use proof a matched code minted is the credential, checked in submit_interest_form.',
  'PublicInterestFormController.previewWithdrawal':
    'What a "Withdraw or delete my info" link is for (#5977); the single-purpose emailed token is the credential, and it answers only the chapter\'s name.',
  'PublicInterestFormController.withdraw':
    'Withdraws from a chapter or deletes the recruitment information (#5977); the single-purpose emailed token is the credential, spent by the call.',
  'CouncilScreenController.get':
    "A council event's code on the big screen (#8909), opened from a link on a slide on whatever computer is presenting; the unguessable key names one event, and it answers the event's name, the code while check-in is open, and which chapters are here.",
  'CouncilCheckInController.start':
    "A scan at a council event (#8909), before anyone signs in; the signed code is the credential, checked in the service, and it answers a ten-minute pass and the event's chapters by name.",
  'CouncilCheckInController.typed':
    'The short form at a council event for someone not on Frapp (#8909); the pass a scanned code turned into is the credential, and it adds one name to the sign-in sheet.',
  'WaitlistController.join':
    "Puts a chapter's address on the marketing site's waitlist (#7520), from frapp.live with no account; it answers the same way, as fast, whether or not the address was on the list, and only a new address is mailed.",
  'WaitlistController.saveDetails':
    'Adds the school and organization to a waitlist sign-up (#7520); the 256-bit token the join answered is the credential (only its hash is stored), and a token from joining with an address already on the list only fills details still empty.',
};

/** Routes for a signed-in user that are about the user, not a chapter. */
const USER_ROUTES: Record<string, string> = {
  'AiConnectionController.open':
    'An AI app asking the caller to connect it (#8039); Auth answers only the member it was started for.',
  'AiConnectionController.approve':
    'Connects it to a chapter named in the body; the service checks the caller is in it and holds ai:connect there.',
  'AiConnectionController.decline': "The caller's own no.",
  'AiConnectionController.release':
    "Lets another account answer it (#9416); only the caller's own open request is let go of.",
  'AiConsentController.getConsent': "The caller's own AI consent.",
  'AiConsentController.answerConsent': "The caller's own AI consent.",
  'AnalyticsController.getIdentity':
    'Analytics identity for the caller; a chapter is optional (OptionalChapterId).',
  'AnalyticsController.track': 'Events the caller sends about themselves.',
  'RowController.send':
    'What the app recorded about its own use; the service keeps a chapter only when the caller is in it.',
  'UserController.sendContactEmailCode':
    'Emails a code to an address the caller wants to add (#8944); it stores nothing on the account.',
  'UserController.confirmContactEmail':
    "Adds that address to the caller's own account once its code matches (#8944).",
  'UserController.removeContactEmail':
    "Takes one of the caller's own added addresses off their account (#8944).",
  'UserController.preferContactEmail':
    "Picks which of the caller's own addresses is preferred (#8944).",
  'MemberDeviceController.list':
    "The caller's own signed-in devices (#6564); the SQL reads only their own Auth sessions.",
  'MemberDeviceController.signOut':
    "Signs out one of the caller's own sessions (#6564); the SQL deletes only a session of the caller's Auth user.",
  'MemberDeviceController.signOutOthers':
    "Signs out the caller's own other sessions (#6564), keeping the one asking.",
  'ChapterDirectoryController.search':
    'The public chapter directory, searched before the caller belongs to a chapter.',
  'ChapterController.onboard': 'Creates a chapter; the caller is in none yet.',
  'CouncilsController.create':
    "Starts a council (#5933); the caller is in none yet, and the service checks they're verified at its school.",
  'CouncilReviewsController.open':
    "The Frapp team's check of a council (#8756), before the caller is anything to it; the 256-bit token in the body, from the team inbox's email, is the credential (only its hash is stored).",
  'CouncilReviewsController.decide':
    'Approves a council or asks it for more (#8756); the same token is the credential, and decide_council_review refuses someone in the council and records who answered.',
  'TeamReportController.list':
    "Frapp's team only: FrappTeamGuard refuses any verified address outside FRAPP_TEAM_EMAILS. What it reads belongs to no chapter.",
  'TeamReportController.attachments': "Frapp's team only, by the same guard.",
  'TeamReportController.close': "Frapp's team only, by the same guard.",
  'TeamReportController.removeMessage': "Frapp's team only, by the same guard.",
  'TeamReportController.stop': "Frapp's team only, by the same guard.",
  'TeamReportController.liftStop': "Frapp's team only, by the same guard.",
  'SchoolPagesController.mine':
    "What councils share with the caller's own address (#8827), read by the address Auth verified for this sign-in; someone at a school belongs to no council.",
  'CouncilCheckInController.mine':
    "Checks the caller in at a council event (#8909); a scan names no chapter, so the service finds the caller's own among the event's, and the pass from the scanned code is the credential.",
  'CouncilInviteController.listMine':
    "Chapters a council invited by the caller's own address (#9071), read by the address Auth verified for this sign-in; the caller is in no chapter yet.",
  'SchoolCouncilsController.list':
    "A school's councils (#8757), for someone starting or joining one; the service answers none unless they're verified at the school.",
  'SchoolCouncilsController.ask':
    "Asks to join a council (#8757); the caller is in none yet, and the service checks it's at a school they're verified at.",
  'ChapterController.listForCurrentUser': "The caller's own chapters.",
  'ChapterController.activate':
    'Activates a chapter the caller is creating; the service checks ownership.',
  'SchoolController.search':
    'Schools are global reference data, searched before the caller has verified anywhere (#5929).',
  'SchoolController.listMine': "The caller's own school memberships (#5929).",
  'SchoolController.listMyChapters':
    "Chapters at the caller's own school, before they have a chapter (#7767): names and member counts, no member's name.",
  'SchoolController.listForDomain':
    'The schools an email address is at (#8757): global reference data, asked before the caller has verified anywhere.',
  'SchoolController.confirmSignInAddress':
    "Verifies the caller at a school by the address Auth confirmed for their own account (#8757); it writes only the caller's membership.",
  'SchoolController.startVerification':
    "Sends a code to the caller's own school address; ceilings per address, IP and account are counted by the database (#5929).",
  'SchoolController.confirmVerification':
    "Checks the caller's own code and writes only the caller's membership (#5929).",
  'TenantController.resolve':
    "One of the caller's own tenants by its slug; the service answers 404 for anyone else's (#5918).",
  'InviteController.preview':
    'Reads an invite by its token before the caller has joined.',
  'InviteController.redeem':
    'Joins a chapter by invite token; the invite names the chapter.',
  'InviteController.listMine': 'Invites addressed to the caller.',
  'InviteController.askForNewLink':
    "Asks a dead invite's sender for a new link; the caller is in no chapter the invite names yet.",
  'NewFrappPreviewController.get':
    "The caller's own new Frapp preview switch (#6443).",
  'NewFrappPreviewController.set':
    "The caller's own new Frapp preview switch (#6443) and its own first-time notice mark (#6484); every signed-in account may write them since 2026-12-10.",
  'ReleaseRingController.get': "The caller's own release ring (#7336).",
  'NotificationController.registerPushToken': "The caller's own device token.",
  'NotificationController.removePushToken': "The caller's own device token.",
  'NotificationController.getPreferences':
    "The caller's own notification preferences.",
  'NotificationController.updatePreference':
    "The caller's own notification preferences.",
  'NotificationController.getSettings':
    "The caller's own notification settings.",
  'NotificationController.updateSettings':
    "The caller's own notification settings.",
  'UserController.getMe': 'The caller.',
  'UserController.getMyLegalAcceptance': 'The caller.',
  'UserController.acceptLegalTerms': 'The caller.',
  'UserController.getMyWhatsNewSeen': 'The caller.',
  'UserController.recordMyWhatsNewSeen': 'The caller.',
  'UserController.updateMe': 'The caller.',
  'UserController.deleteMe': "The caller's own account deletion.",
  'UserController.removeAvatar': "The caller's own photo.",
};

/** Campus routes behind `SchoolGuard`: any live member of the named school. */
const SCHOOL_ROUTES: Record<string, string> = {
  'SchoolPageController.get':
    "The school in x-school-id and the caller's own membership there (#5929).",
};

/** Chapter routes any member may call, with no permission beyond membership. */
const MEMBERSHIP_ONLY_ROUTES: Record<string, string> = {
  'AskHistoryDeleteController.removeAll':
    "Deletes the caller's own kept Ask chats in the chapter (#7364); a member may delete what Frapp kept of theirs whatever their role now holds.",
  'AskHistoryDeleteController.remove':
    "Deletes one of the caller's own kept Ask chats (#7364); the service keys the delete by the caller, so no one else's can be reached.",
  'ConnectedAiAppsController.list':
    "The caller's own connected AI apps (#9371); connecting one needs ai:connect.",
  'ConnectedAiAppsController.disconnect':
    "Ends the caller's own, so losing ai:connect never traps one.",
  'GoogleCalendarController.status':
    "The caller's own Google Calendar connection; connecting needs members:view.",
  'GoogleCalendarController.disconnect':
    "Ends the caller's own Google Calendar connection, so losing members:view never traps one.",
  'MeetingNotesController.list':
    'Minutes the caller may take notes on (#4935); the service lists only drafts whose event shows itself to them, to officers with meetings:record or members the author added.',
  'MeetingNotesController.get':
    'The caller’s own notes (#4935); a member the author added may hold no meetings permission, so the service decides and answers 404 otherwise.',
  'MeetingNotesController.save':
    'The caller’s own notes (#4935), by the same rule as reading them.',
  'MeetingNotesController.add':
    'Adding a note-taker (#4935); the service lets only the minutes’ author or a meetings:edit holder.',
  'MeetingNotesController.remove':
    'Removing a note-taker (#4935): the author or a meetings:edit holder, or the note-taker themselves, checked in the service.',
  'AttendanceController.checkIn':
    'Any member checks themselves in; the check-in token and window are verified in the service.',
  'UserController.getMyPermissions':
    "The caller's own permissions in the active chapter.",
  'UserController.requestAvatarUploadUrl':
    "The caller's own photo, stored under the active chapter.",
  'UserController.confirmAvatarUpload':
    "The caller's own photo, stored under the active chapter.",
  'SuggestionController.list':
    'The suggestions board (#8869): one board every member of every chapter reads. The database gives names only for the caller’s own chapter.',
  'SuggestionController.matches':
    'The same board, looked through while a member types a new suggestion.',
  'SuggestionController.read':
    'One suggestion on it, with the same names left out.',
  'SuggestionController.post':
    'Any member may suggest something, up to a daily limit.',
  'SuggestionController.edit':
    'The caller’s own; the update is keyed by its writer, and answers 404 otherwise.',
  'SuggestionController.delete':
    'The caller’s own; the delete is keyed by its writer, and answers 404 otherwise.',
  'SuggestionController.upvote': 'The caller’s own upvote.',
  'SuggestionController.removeUpvote': 'The caller’s own upvote.',
  'SuggestionController.comment': 'Any member may comment.',
  'SuggestionController.deleteComment':
    'The caller’s own, or anyone’s for Frapp’s team; the service answers 404 otherwise.',
  'SuggestionController.report':
    'Any member may report what another wrote; it goes to Frapp’s team, never to officers.',
  'SuggestionController.block':
    'Any member may block whoever wrote something here.',
  'SuggestionController.blocks':
    'The caller’s own blocks, which never say who is blocked.',
  'SuggestionController.unblock':
    'The caller’s own block; the delete is keyed by the caller.',
  'SuggestionTeamController.answer':
    'Frapp’s team, which is no chapter’s permission: SuggestionTeamService refuses any verified address outside FRAPP_TEAM_EMAILS.',
  'SuggestionTeamController.setState':
    'Frapp’s team only, by the same check in SuggestionTeamService.',
  'SuggestionTeamController.merge':
    'Frapp’s team only, by the same check in SuggestionTeamService.',
  'SuggestionTeamController.remove':
    'Frapp’s team only, by the same check in SuggestionTeamService.',
};

/** Parameter decorators whose value only `ChapterGuard` sets. */
/** `Controller.handler:param` id params that are not uuids, with why. */
const NON_UUID_ID_PARAMS: Record<string, string> = {
  'AiConnectionController.open:requestId':
    "Supabase Auth's own id for the request, not a Frapp row",
  'AiConnectionController.approve:requestId':
    "Supabase Auth's own id for the request, not a Frapp row",
  'AiConnectionController.decline:requestId':
    "Supabase Auth's own id for the request, not a Frapp row",
  'AiConnectionController.release:requestId':
    "Supabase Auth's own id for the request, not a Frapp row",
  'GifController.removeFavorite:gifId':
    "the GIF provider's own id, not a Frapp row",
  'EventController.removeAgendaItem:itemId':
    "an agenda item's id, made by the client and only ever compared with the stored list's",
};

const CHAPTER_ARGS = {
  CurrentChapterId,
  CurrentMember,
  CurrentEnabledModules,
};

/** The factory Nest stores for a `createParamDecorator` decorator. */
function factoryOf(decorator: () => ParameterDecorator): unknown {
  class Probe {
    handler(_value: unknown): void {}
  }
  decorator()(Probe.prototype, 'handler', 0);
  const args = Reflect.getMetadata(ROUTE_ARGS_METADATA, Probe, 'handler') as
    Record<string, { factory?: unknown }> | undefined;
  const [entry] = Object.values(args ?? {});
  return entry?.factory;
}

function guardNames(target: object): string[] {
  const guards = (Reflect.getMetadata(GUARDS_METADATA, target) ??
    []) as GuardRef[];
  return guards.map((guard) => guard.name);
}

function declaredPermissions(target: object): string[] {
  return [
    ...((Reflect.getMetadata(PERMISSIONS_KEY, target) ?? []) as string[]),
    ...((Reflect.getMetadata(PERMISSIONS_ANY_KEY, target) ?? []) as string[]),
  ];
}

function collectRoutes(): Route[] {
  const routes: Route[] = [];
  const files = readdirSync(__dirname).filter((file) =>
    file.endsWith('.controller.ts'),
  );
  for (const file of files) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- every controller in the directory, without a hand-kept list
    const exported = require(join(__dirname, file)) as Record<string, unknown>;
    for (const controller of Object.values(exported)) {
      if (typeof controller !== 'function') continue;
      if (Reflect.getMetadata(PATH_METADATA, controller) === undefined) {
        continue;
      }
      const proto = (controller as { prototype: Record<string, unknown> })
        .prototype;
      for (const name of Object.getOwnPropertyNames(proto)) {
        const handler = proto[name];
        if (name === 'constructor' || typeof handler !== 'function') continue;
        const verb = Reflect.getMetadata(METHOD_METADATA, handler) as
          RequestMethod | undefined;
        if (verb === undefined) continue;
        const args = (Reflect.getMetadata(
          ROUTE_ARGS_METADATA,
          controller,
          name,
        ) ?? {}) as Record<
          string,
          { factory?: unknown; data?: unknown; pipes?: unknown[] }
        >;
        routes.push({
          key: `${controller.name}.${name}`,
          verb: RequestMethod[verb],
          guards: [...guardNames(controller), ...guardNames(handler)],
          permissions: [
            ...declaredPermissions(controller),
            ...declaredPermissions(handler),
          ],
          argFactories: Object.values(args).map((arg) => arg.factory),
          // `@Param` keys read `${RouteParamtypes.PARAM}:<index>`; a custom
          // decorator such as `@CurrentUser('id')` carries a `data` too.
          params: Object.entries(args)
            .filter(([key]) => key.startsWith(`${RouteParamtypes.PARAM}:`))
            .map(([, arg]) => ({
              name: String(arg.data),
              pipes: arg.pipes ?? [],
            })),
        });
      }
    }
  }
  return routes;
}

const has = (route: Route, guard: string) => route.guards.includes(guard);

describe('API route access ledger', () => {
  const routes = collectRoutes();

  it('finds the controllers (a broken discovery would pass everything below)', () => {
    expect(routes.length).toBeGreaterThan(300);
    expect(routes.map((r) => r.key)).toContain('ChatController.sendMessage');
  });

  it('every controller lives in this directory, where discovery looks', () => {
    const src = join(__dirname, '..', '..');
    const elsewhere = readdirSync(src, { recursive: true })
      .map(String)
      .filter((file) => file.endsWith('.controller.ts'))
      .filter((file) => dirname(join(src, file)) !== __dirname);

    expect(elsewhere).toEqual([]);
  });

  it('every route without a signed-in user is a listed public route', () => {
    const unlisted = routes
      .filter((r) => !has(r, 'SupabaseAuthGuard'))
      .map((r) => r.key)
      .filter((key) => !(key in PUBLIC_ROUTES));

    expect(unlisted).toEqual([]);
  });

  it('every signed-in route outside a chapter is a listed user route', () => {
    const unlisted = routes
      .filter(
        (r) =>
          has(r, 'SupabaseAuthGuard') &&
          !has(r, 'ChapterGuard') &&
          !has(r, 'SchoolGuard'),
      )
      .map((r) => r.key)
      .filter((key) => !(key in USER_ROUTES));

    expect(unlisted).toEqual([]);
  });

  it('every route behind SchoolGuard is a listed school route, after auth and never with ChapterGuard', () => {
    // SchoolGuard reads the user SupabaseAuthGuard attached; beside
    // ChapterGuard a request would act in a school and a chapter at once.
    const school = routes.filter((r) => has(r, 'SchoolGuard'));
    const wrong = school
      .filter(
        (r) =>
          !(r.key in SCHOOL_ROUTES) ||
          has(r, 'ChapterGuard') ||
          has(r, 'PermissionsGuard') ||
          r.guards.indexOf('SupabaseAuthGuard') < 0 ||
          r.guards.indexOf('SupabaseAuthGuard') >
            r.guards.indexOf('SchoolGuard'),
      )
      .map((r) => `${r.key}: ${r.guards.join(' → ')}`);

    expect(school.length).toBeGreaterThan(0);
    expect(wrong).toEqual([]);
  });

  it('every chapter route checks permissions, or is listed as membership only', () => {
    const unlisted = routes
      .filter((r) => has(r, 'ChapterGuard') && !has(r, 'PermissionsGuard'))
      .map((r) => r.key)
      .filter((key) => !(key in MEMBERSHIP_ONLY_ROUTES));

    expect(unlisted).toEqual([]);
  });

  it('every route behind PermissionsGuard declares a permission', () => {
    // With none declared the guard returns true for any member.
    const open = routes
      .filter((r) => has(r, 'PermissionsGuard') && r.permissions.length === 0)
      .map((r) => r.key);

    expect(open).toEqual([]);
  });

  it('guards run in order: auth, then chapter, then permissions', () => {
    // ChapterGuard reads the user SupabaseAuthGuard attached, and
    // PermissionsGuard reads the member and chapter ChapterGuard attached; out
    // of order, each sees nothing and refuses, or worse, reads a stale value.
    const order = ['SupabaseAuthGuard', 'ChapterGuard', 'PermissionsGuard'];
    const misordered = routes
      .filter((r) => {
        const seen = r.guards.filter((g) => order.includes(g));
        const expected = order.filter((g) => seen.includes(g));
        return seen.join() !== expected.join();
      })
      .map((r) => `${r.key}: ${r.guards.join(' → ')}`);

    expect(misordered).toEqual([]);
  });

  it('PermissionsGuard never runs without ChapterGuard', () => {
    // It scopes the role lookup to the chapter ChapterGuard pinned; without
    // one it refuses every caller.
    const orphaned = routes
      .filter((r) => has(r, 'PermissionsGuard') && !has(r, 'ChapterGuard'))
      .map((r) => r.key);

    expect(orphaned).toEqual([]);
  });

  it('only chapter routes read the chapter, member or modules ChapterGuard sets', () => {
    // Off a ChapterGuard route these resolve to undefined, and a service
    // handed an undefined chapter id builds an unscoped query.
    const factories = Object.entries(CHAPTER_ARGS).map(
      ([name, decorator]) => [name, factoryOf(decorator)] as const,
    );
    const misuse = routes
      .filter((r) => !has(r, 'ChapterGuard'))
      .flatMap((r) =>
        factories
          .filter(([, factory]) => r.argFactories.includes(factory))
          .map(([name]) => `${r.key} reads @${name}()`),
      );

    expect(
      factories.every(([, factory]) => typeof factory === 'function'),
    ).toBe(true);
    expect(misuse).toEqual([]);
  });

  it('every declared permission is one the API knows', () => {
    // A typo is a route no role can ever reach, discovered by a member.
    const known = new Set<string>(Object.values(SystemPermissions));
    const unknown = routes.flatMap((r) =>
      r.permissions
        .filter((permission) => !known.has(permission))
        .map((permission) => `${r.key}: ${permission}`),
    );

    expect(unknown).toEqual([]);
  });

  it('the ledgers name only routes that still exist in that tier', () => {
    const byKey = new Map(routes.map((r) => [r.key, r]));
    const stale = [
      ...Object.keys(PUBLIC_ROUTES).filter((key) => {
        const r = byKey.get(key);
        return !r || has(r, 'SupabaseAuthGuard');
      }),
      ...Object.keys(USER_ROUTES).filter((key) => {
        const r = byKey.get(key);
        return !r || !has(r, 'SupabaseAuthGuard') || has(r, 'ChapterGuard');
      }),
      ...Object.keys(SCHOOL_ROUTES).filter((key) => {
        const r = byKey.get(key);
        return !r || !has(r, 'SchoolGuard');
      }),
      ...Object.keys(MEMBERSHIP_ONLY_ROUTES).filter((key) => {
        const r = byKey.get(key);
        return !r || !has(r, 'ChapterGuard') || has(r, 'PermissionsGuard');
      }),
    ];

    expect(stale).toEqual([]);
  });

  // #4621 / #5420: an id that isn't a uuid must be a 400 at the route. Without
  // the pipe it reaches a uuid-typed Postgres filter, which answers 22P02, and
  // the member gets a 500 that Sentry reports as an error.
  it('every id path param is checked as a uuid, or is a listed non-uuid id', () => {
    const unchecked = routes.flatMap((r) =>
      r.params
        .filter((p) => /(^id|Id)$/.test(p.name))
        .filter((p) => !NON_UUID_ID_PARAMS[`${r.key}:${p.name}`])
        .filter(
          (p) =>
            !p.pipes.some(
              (pipe) => pipe === ParseUUIDPipe || pipe instanceof ParseUUIDPipe,
            ),
        )
        .map((p) => `${r.key}:${p.name}`),
    );

    expect(unchecked).toEqual([]);
  });

  it('the non-uuid id list names only params that still exist', () => {
    const present = new Set(
      routes.flatMap((r) => r.params.map((p) => `${r.key}:${p.name}`)),
    );
    expect(
      Object.keys(NON_UUID_ID_PARAMS).filter((key) => !present.has(key)),
    ).toEqual([]);
  });
});
