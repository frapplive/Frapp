// An organizer's attendance marks when two writers meet, against the real
// database (#6449; `spec/behavior/events.md` § Take attendance).
//
// The PGlite tier (`scripts/pglite/tiers/attendance-marks.mjs`, run by CI)
// proves what one writer does: Here and Late pay once, Excused and a clear
// take the points back, the excuse follows the mark. PGlite is one
// connection, so it cannot show the reason the write is one SQL function at
// all: two organizers tapping the same person, or the same button, at the
// same moment. Only two real connections can, and that is this file.
//
// Run: `npm run test:integration -w apps/api` (needs a local Supabase stack;
// skips cleanly without one). CI runs it in the advisory `api-integration-tests` job (docs/guides/testing.md §6a).

import { randomUUID } from 'node:crypto';
import { SupabaseAttendanceRepository } from '../../src/infrastructure/supabase/repositories/supabase-attendance.repository';
import type { FrappSupabaseClient } from '../../src/infrastructure/supabase/database.types';
import type { AttendanceMark } from '../../src/domain/entities/event-attendance.entity';
import { createServiceRoleClient, describeIntegration } from './stack';

describeIntegration("An organizer's attendance marks under concurrency", () => {
  let supabase: FrappSupabaseClient;
  let repo: SupabaseAttendanceRepository;

  const chapterId = randomUUID();
  const organizerId = randomUUID();
  const memberIds = Array.from({ length: 12 }, () => randomUUID());
  const eventId = randomUUID();

  const assertOk = (label: string, error: { message: string } | null) => {
    if (error) throw new Error(`seed ${label}: ${error.message}`);
  };

  beforeAll(async () => {
    supabase = createServiceRoleClient();
    repo = new SupabaseAttendanceRepository(supabase);

    assertOk(
      'chapters',
      (
        await supabase.from('chapters').insert({
          id: chapterId,
          name: `marks-${chapterId.slice(0, 8)}`,
          university: 'Integration Test University',
        } as never)
      ).error,
    );
    assertOk(
      'users',
      (
        await supabase.from('users').insert(
          [organizerId, ...memberIds].map((id) => ({
            id,
            supabase_auth_id: randomUUID(),
            email: `marks-${id}@example.test`,
            display_name: 'Marks',
          })) as never,
        )
      ).error,
    );
    const start = new Date();
    assertOk(
      'events',
      (
        await supabase.from('events').insert({
          id: eventId,
          chapter_id: chapterId,
          name: 'Chapter',
          start_time: start.toISOString(),
          end_time: new Date(start.getTime() + 60 * 60 * 1000).toISOString(),
          point_value: 10,
        } as never)
      ).error,
    );
  });

  afterAll(async () => {
    if (!supabase) return;
    await supabase
      .from('point_transactions')
      .delete()
      .eq('chapter_id', chapterId);
    await supabase.from('event_attendance').delete().eq('event_id', eventId);
    await supabase.from('events').delete().eq('id', eventId);
    await supabase
      .from('users')
      .delete()
      .in('id', [organizerId, ...memberIds]);
    await supabase.from('chapters').delete().eq('id', chapterId);
  });

  const mark = (userId: string, status: AttendanceMark | null) =>
    repo.setMarkAtomic({
      eventId,
      userId,
      chapterId,
      status,
      markedBy: organizerId,
      pointValue: 10,
      eventName: 'Chapter',
      checkInTime: null,
      absentWhenCleared: false,
      keepOthersAbsent: false,
      studyMinutes: null,
    });

  const allHere = (userIds: string[]) =>
    repo.markHereAtomic({
      eventId,
      userIds,
      chapterId,
      markedBy: organizerId,
      pointValue: 10,
      eventName: 'Chapter',
      checkInTime: null,
      studyMinutes: null,
    });

  async function earned(userId: string): Promise<number> {
    const { data, error } = await supabase
      .from('point_transactions')
      .select('amount, metadata')
      .eq('user_id', userId)
      .eq('category', 'ATTENDANCE');
    assertOk('ledger read', error);
    return ((data ?? []) as { amount: number }[]).reduce(
      (sum, row) => sum + row.amount,
      0,
    );
  }

  async function statusOf(userId: string): Promise<string | null> {
    const { data, error } = await supabase
      .from('event_attendance')
      .select('status')
      .eq('event_id', eventId)
      .eq('user_id', userId)
      .maybeSingle();
    assertOk('attendance read', error);
    return (data as { status: string } | null)?.status ?? null;
  }

  it('pays once when eight Here taps for one person race', async () => {
    const [member] = memberIds;
    const writes = await Promise.all(
      Array.from({ length: 8 }, () => mark(member, 'PRESENT')),
    );

    expect(writes.filter((write) => write.changed)).toHaveLength(1);
    expect(await statusOf(member)).toBe('PRESENT');
    expect(await earned(member)).toBe(10);
  });

  it('leaves the points matching the mark that won, whatever order a run of taps lands in', async () => {
    const member = memberIds[1];
    const taps: (AttendanceMark | null)[] = [
      'PRESENT',
      'EXCUSED',
      null,
      'LATE',
      'PRESENT',
      null,
      'EXCUSED',
      'LATE',
    ];
    for (let round = 0; round < 5; round += 1) {
      await Promise.all(taps.map((status) => mark(member, status)));
      const status = await statusOf(member);
      expect(await earned(member)).toBe(
        status === 'PRESENT' || status === 'LATE' ? 10 : 0,
      );
    }
  });

  it("pays once when a member's own check-in races the organizer's Here", async () => {
    const member = memberIds[2];
    await Promise.all([
      repo.checkInAtomic(
        eventId,
        member,
        chapterId,
        new Date().toISOString(),
        10,
        'Chapter',
      ),
      mark(member, 'PRESENT'),
      mark(member, 'LATE'),
    ]);

    expect(await earned(member)).toBe(10);
  });

  it('marks everyone once when two organizers press Mark all here at once, in opposite orders', async () => {
    const everyone = memberIds.slice(3);
    const [first, second] = await Promise.all([
      allHere(everyone),
      allHere([...everyone].reverse()),
    ]);

    // Each person was marked by exactly one of the two presses, and neither
    // press failed on the other's locks.
    expect([...first, ...second].sort()).toEqual([...everyone].sort());
    for (const member of everyone) {
      expect(await statusOf(member)).toBe('PRESENT');
      expect(await earned(member)).toBe(10);
    }
  });
});
