import { ActivityLayoutController } from './activity-layout.controller';

/**
 * The retired `/v1/activity/layout` routes, kept only for the mobile builds
 * already in the stores (Paul, 2026-12-18): always the default, and nothing
 * saved.
 */
describe('ActivityLayoutController (retired)', () => {
  const controller = new ActivityLayoutController();
  const DEFAULT = { card_order: [], hidden_cards: [], saved: false };

  it('answers the default layout', () => {
    expect(controller.get()).toEqual(DEFAULT);
  });

  it('saves nothing, and answers the default again', () => {
    expect(
      controller.save({ card_order: ['todo'], hidden_cards: ['nudge'] }),
    ).toEqual(DEFAULT);
    expect(controller.get()).toEqual(DEFAULT);
  });

  it('resets nothing', () => {
    expect(controller.reset()).toBeUndefined();
  });
});
