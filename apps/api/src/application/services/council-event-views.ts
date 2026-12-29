import {
  COUNCIL_EVENT_REFUSAL,
  isCouncilCheckInOpen,
  type CouncilEventNeedKind,
} from '@repo/validation';
import type { CouncilEvent } from '#domain/entities/council-event.entity';
import { NotFoundError } from '#domain/errors/domain-error';
import {
  chapterCardColor,
  chapterCardMarkText,
} from '#domain/utils/chapter-card-mark';

/** A council or chapter as another tenant, or a public page, names it. */
export interface CouncilEventTenant {
  id: string;
  name: string;
  /** What its mark shows; null for its initials. */
  mark_text: string | null;
  /** What its mark is cut from. */
  color: string;
}

/** What both sides read of an event. */
export interface CouncilEventView {
  id: string;
  name: string;
  description: string | null;
  location: string | null;
  starts_at: string;
  ends_at: string;
  need_kind: CouncilEventNeedKind;
  need_value: number | null;
  need_roles: string[];
  check_in_open: boolean;
  /** Whether check-in has ever opened, so who came means something. */
  check_in_used: boolean;
}

export function tenantView(tenant: {
  id: string;
  name: string;
  branding?: Record<string, unknown> | null;
}): CouncilEventTenant {
  return {
    id: tenant.id,
    name: tenant.name,
    mark_text: chapterCardMarkText({
      name: tenant.name,
      branding: tenant.branding ?? undefined,
    }),
    color: chapterCardColor(tenant),
  };
}

export function councilEventView(
  event: Pick<
    CouncilEvent,
    | 'id'
    | 'name'
    | 'description'
    | 'location'
    | 'starts_at'
    | 'ends_at'
    | 'need_kind'
    | 'need_value'
    | 'need_roles'
    | 'check_in_until'
    | 'check_in_opened_at'
  >,
): CouncilEventView {
  return {
    id: event.id,
    name: event.name,
    description: event.description,
    location: event.location,
    starts_at: event.starts_at,
    ends_at: event.ends_at,
    need_kind: event.need_kind,
    need_value: event.need_value,
    need_roles: event.need_roles,
    check_in_open: isCouncilCheckInOpen(event),
    check_in_used: event.check_in_opened_at !== null,
  };
}

export function councilEventNotFound(): NotFoundError {
  return new NotFoundError({
    code: COUNCIL_EVENT_REFUSAL.notFound,
    message: "That event isn't here anymore.",
  });
}
