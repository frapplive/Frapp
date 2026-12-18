import { MemberNudgeController } from './member-nudge.controller';

/**
 * The retired `/v1/nudges` routes, kept only for the mobile builds already in
 * the stores (Paul, 2026-12-18): no nudge, the switch off, and nothing kept.
 */
describe('MemberNudgeController (retired)', () => {
  const controller = new MemberNudgeController();
  const ID = '00000000-0000-4000-8000-000000000001';

  it('serves no nudge', () => {
    expect(controller.current()).toEqual({ nudge: null });
  });

  it('keeps nothing when a nudge is seen or dismissed', () => {
    expect(controller.seen(ID)).toBeUndefined();
    expect(controller.dismiss(ID, { reason: 'not_now' })).toBeUndefined();
  });

  it('reads the switch as off, and leaves it off when a build turns it on', () => {
    expect(controller.settings()).toEqual({ enabled: false });
    expect(controller.updateSettings({ enabled: true })).toEqual({
      enabled: false,
    });
  });
});
