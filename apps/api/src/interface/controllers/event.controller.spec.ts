import { BadRequestException, ParseUUIDPipe } from '@nestjs/common';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { RouteParamtypes } from '@nestjs/common/enums/route-paramtypes.enum';
import { EventController } from './event.controller';
import type { EventService } from '../../application/services/event.service';

// #4808: the event read says when check-in needs an officer's code, so web
// says to scan rather than offering a Check in the server refuses.
describe('EventController.getOne', () => {
  it('adds check_in_needs_code from the live screens', async () => {
    const findById = jest
      .fn()
      .mockResolvedValue({ id: 'evt-1', chapter_id: 'ch-1', name: 'Meeting' });
    const checkInNeedsCode = jest.fn().mockResolvedValue(true);
    const organizerPowers = jest.fn().mockResolvedValue({
      can_take_attendance: true,
      can_decide_excuses: false,
    });
    const controller = new EventController({
      findById,
      checkInNeedsCode,
      organizerPowers,
    } as unknown as EventService);

    await expect(controller.getOne('ch-1', 'evt-1', 'user-1')).resolves.toEqual(
      {
        id: 'evt-1',
        chapter_id: 'ch-1',
        name: 'Meeting',
        check_in_needs_code: true,
        can_take_attendance: true,
        can_decide_excuses: false,
      },
    );
    expect(findById).toHaveBeenCalledWith('evt-1', 'ch-1', 'user-1');
    expect(checkInNeedsCode).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'evt-1', chapter_id: 'ch-1' }),
      'user-1',
    );
    // #7000: who takes attendance comes from the server's one rule.
    expect(organizerPowers).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'evt-1' }),
      'ch-1',
      'user-1',
    );
  });

  it('reads no screens for an event the viewer cannot see', async () => {
    const findById = jest.fn().mockRejectedValue(new Error('Event not found'));
    const checkInNeedsCode = jest.fn();
    const controller = new EventController({
      findById,
      checkInNeedsCode,
    } as unknown as EventService);

    await expect(controller.getOne('ch-1', 'evt-1', 'user-1')).rejects.toThrow(
      'Event not found',
    );
    expect(checkInNeedsCode).not.toHaveBeenCalled();
  });
});

// #4621 / #5420: a malformed event id is a 400 at the route, never a 500 from
// a uuid-typed Postgres filter (22P02) that Sentry reports as an error.
describe('EventController id params', () => {
  const routes = ['getOne', 'update', 'delete'] as const;

  it.each(routes)('%s checks :id with ParseUUIDPipe', (route) => {
    const args = Reflect.getMetadata(
      ROUTE_ARGS_METADATA,
      EventController,
      route,
    ) as Record<string, { data?: unknown; pipes?: unknown[] }>;
    // `@Param` keys read `${RouteParamtypes.PARAM}:<index>`; a custom
    // decorator such as `@CurrentUser('id')` carries the same `data`.
    const idParam = Object.entries(args).find(
      ([key, arg]) =>
        key.startsWith(`${RouteParamtypes.PARAM}:`) && arg.data === 'id',
    )?.[1];
    expect(idParam?.pipes).toContain(ParseUUIDPipe);
  });

  it('turns a malformed id into a 400', async () => {
    const pipe = new ParseUUIDPipe();
    const meta = { type: 'param', data: 'id' } as const;
    await expect(pipe.transform('evt-1', meta)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    const uuid = '11111111-1111-4111-8111-111111111111';
    await expect(pipe.transform(uuid, meta)).resolves.toBe(uuid);
  });
});
