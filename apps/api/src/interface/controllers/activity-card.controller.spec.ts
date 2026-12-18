import { ActivityCardController } from './activity-card.controller';

/**
 * The retired `/v1/activity/card` routes, kept only for the mobile builds
 * already in the stores (Paul, 2026-12-18): no card, an empty tray, the
 * switch off, and nothing kept.
 */
describe('ActivityCardController (retired)', () => {
  const controller = new ActivityCardController();

  it('serves no card and an empty tray', () => {
    expect(controller.card()).toEqual({ card: null, tray: [] });
  });

  it('keeps nothing when a card is seen or waved off', () => {
    expect(
      controller.seen({ id: '00000000-0000-4000-8000-000000000001' }),
    ).toBeUndefined();
    expect(
      controller.dismiss({ kind: 'event_soon', subject_key: 'event-1' }),
    ).toBeUndefined();
  });

  it('reads the switch as off, and leaves it off when a build turns it on', () => {
    expect(controller.settings()).toEqual({ enabled: false });
    expect(controller.updateSettings({ enabled: true })).toEqual({
      enabled: false,
    });
  });
});
