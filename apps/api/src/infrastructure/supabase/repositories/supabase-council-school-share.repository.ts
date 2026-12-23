import { Inject, Injectable } from '@nestjs/common';
import type { SchoolPiece } from '@repo/validation';
import { isUniqueViolationOf } from '#domain/constants/postgres-error-codes';
import type {
  ClaimedCouncilSchoolMail,
  CouncilSchoolShare,
} from '#domain/entities/council-school-share.entity';
import type {
  ICouncilSchoolShareRepository,
  SchoolMasterList,
} from '#domain/repositories/council-school-share.repository.interface';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';

const COLUMNS =
  'id, council_id, email, pieces, opened_at, mail_due_at, created_at, ' +
  'creator:users!council_school_shares_created_by_fkey(display_name, deleted_at), ' +
  'opener:users!council_school_shares_opened_by_fkey(display_name)';

interface Row extends Omit<CouncilSchoolShare, 'shared_by' | 'opened_by_name'> {
  creator: { display_name: string; deleted_at: string | null } | null;
  opener: { display_name: string } | null;
}

/**
 * What councils share with their schools (#8827). Every read and write is
 * keyed by the council, but for the two that belong to no one council: the
 * reader's own shares, by the address Auth verified, and the email sweep.
 */
@Injectable()
export class SupabaseCouncilSchoolShareRepository implements ICouncilSchoolShareRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async findByCouncil(councilId: string): Promise<CouncilSchoolShare[]> {
    const { data, error } = await this.supabase
      .from('council_school_shares')
      .select(COLUMNS)
      .eq('council_id', councilId)
      .order('created_at');
    if (error) throw new SupabaseQueryError(error);
    return (data as unknown as Row[]).map(shareOf);
  }

  async findByEmail(email: string): Promise<CouncilSchoolShare[]> {
    const { data, error } = await this.supabase
      .from('council_school_shares')
      .select(
        `${COLUMNS}, council:chapters!council_school_shares_council_id_fkey!inner(council_verified_at)`,
      )
      .eq('email', email)
      .not('council.council_verified_at', 'is', null)
      .order('created_at');
    if (error) throw new SupabaseQueryError(error);
    return (data as unknown as Row[]).map(shareOf);
  }

  async create(row: {
    council_id: string;
    email: string;
    pieces: SchoolPiece[];
    created_by: string;
  }): Promise<string | null> {
    const { data, error } = await this.supabase
      .from('council_school_shares')
      .insert(row)
      .select('id')
      .single();
    if (isUniqueViolationOf(error, 'council_school_shares_address_key')) {
      return null;
    }
    if (error) throw new SupabaseQueryError(error);
    return data.id;
  }

  async setPieces(
    councilId: string,
    id: string,
    pieces: SchoolPiece[],
  ): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('council_school_shares')
      .update({ pieces, updated_at: new Date().toISOString() })
      .eq('council_id', councilId)
      .eq('id', id)
      .select('id');
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).length > 0;
  }

  async delete(councilId: string, id: string): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('council_school_shares')
      .delete()
      .eq('council_id', councilId)
      .eq('id', id)
      .select('id');
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).length > 0;
  }

  async markOpened(ids: string[], userId: string): Promise<void> {
    const { error } = await this.supabase
      .from('council_school_shares')
      .update({ opened_at: new Date().toISOString(), opened_by: userId })
      .in('id', ids);
    if (error) throw new SupabaseQueryError(error);
  }

  async readList(
    councilId: string,
    actorUserId: string,
    fields: string[],
  ): Promise<SchoolMasterList | null> {
    const { data, error } = await this.supabase.rpc('council_school_list', {
      p_council_id: councilId,
      p_actor_user_id: actorUserId,
      p_fields: fields,
    });
    if (error) throw new SupabaseQueryError(error);
    return data as unknown as SchoolMasterList | null;
  }

  async claimMail(
    limit: number,
    shareId?: string,
  ): Promise<ClaimedCouncilSchoolMail[]> {
    const { data, error } = await this.supabase.rpc(
      'claim_council_school_mail',
      { p_limit: limit, ...(shareId ? { p_share_id: shareId } : {}) },
    );
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async markMailed(id: string): Promise<void> {
    const { error } = await this.supabase
      .from('council_school_shares')
      .update({ mail_due_at: null })
      .eq('id', id);
    if (error) throw new SupabaseQueryError(error);
  }
}

function shareOf({ creator, opener, ...row }: Row): CouncilSchoolShare {
  return {
    id: row.id,
    council_id: row.council_id,
    email: row.email,
    pieces: row.pieces,
    opened_at: row.opened_at,
    mail_due_at: row.mail_due_at,
    created_at: row.created_at,
    shared_by: creator && !creator.deleted_at ? creator.display_name : null,
    opened_by_name: opener?.display_name ?? null,
  };
}
