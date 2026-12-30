import { AuthSyncInterceptor } from '../interceptors/auth-sync.interceptor';
import { TestingModule } from '@nestjs/testing';
import { createUnguardedTestingModule } from '#test/helpers/guard-stubs.factory';
import { NotificationController } from './notification.controller';
import { NotificationActionService } from '../../application/services/notification-action.service';
import { NotificationService } from '../../application/services/notification.service';
import {
  RegisterPushTokenDto,
  UpdateNotificationPreferenceDto,
  UpdateUserSettingsDto,
} from '../dtos/notification.dto';

describe('NotificationController', () => {
  let controller: NotificationController;
  let notificationService: jest.Mocked<
    Pick<
      NotificationService,
      | 'registerPushToken'
      | 'removePushToken'
      | 'markNotificationRead'
      | 'markNotificationsRead'
      | 'clearNotifications'
      | 'getPreferences'
      | 'updatePreference'
      | 'getSettings'
      | 'updateSettings'
    >
  >;

  let notificationActions: jest.Mocked<Pick<NotificationActionService, 'list'>>;

  beforeEach(async () => {
    notificationActions = { list: jest.fn() };
    notificationService = {
      registerPushToken: jest.fn(),
      removePushToken: jest.fn(),
      markNotificationRead: jest.fn(),
      markNotificationsRead: jest.fn(),
      clearNotifications: jest.fn(),
      getPreferences: jest.fn(),
      updatePreference: jest.fn(),
      getSettings: jest.fn(),
      updateSettings: jest.fn(),
    };

    const module: TestingModule = await createUnguardedTestingModule({
      controllers: [NotificationController],
      providers: [
        {
          provide: NotificationService,
          useValue: notificationService,
        },
        {
          provide: NotificationActionService,
          useValue: notificationActions,
        },
      ],
    })
      .overrideInterceptor(AuthSyncInterceptor)
      .useValue({ intercept: (context: any, next: any) => next.handle() })
      .compile();

    controller = module.get<NotificationController>(NotificationController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('registerPushToken', () => {
    it('should call notificationService.registerPushToken with correct parameters', async () => {
      const userId = 'user-1';
      const dto: RegisterPushTokenDto = {
        token: 'token-123',
        device_name: 'My iPhone',
        notifications_enabled: false,
        draws_chat_pushes: true,
        opens_shared_chats: true,
        opens_shared_direct: false,
        opens: ['requests'],
      };
      const expectedResult = { id: 'push-1', ...dto, user_id: userId };

      notificationService.registerPushToken.mockResolvedValue(
        expectedResult as any,
      );

      const result = await controller.registerPushToken(userId, dto);

      expect(notificationService.registerPushToken).toHaveBeenCalledWith(
        userId,
        dto.token,
        {
          deviceName: 'My iPhone',
          notificationsEnabled: false,
          drawsChatPushes: true,
          opensSharedChats: true,
          opensSharedDirect: false,
          opens: ['requests'],
        },
      );
      expect(result).toEqual(expectedResult);
    });
  });

  describe('removePushToken', () => {
    it('should call notificationService.removePushToken and return success', async () => {
      const userId = 'user-1';
      const id = 'push-1';

      notificationService.removePushToken.mockResolvedValue(undefined);

      const result = await controller.removePushToken(userId, id);

      expect(notificationService.removePushToken).toHaveBeenCalledWith(
        id,
        userId,
      );
      expect(result).toEqual({ success: true });
    });
  });

  describe('clearNotifications (#3948)', () => {
    it('clears the named rows for the caller in the active chapter', async () => {
      notificationService.clearNotifications.mockResolvedValue({ cleared: 1 });

      const result = await controller.clearNotifications(
        'user-1',
        'chapter-1',
        {
          ids: ['n-1'],
        },
      );

      expect(notificationService.clearNotifications).toHaveBeenCalledWith(
        'user-1',
        'chapter-1',
        ['n-1'],
        undefined,
      );
      expect(result).toEqual({ cleared: 1 });
    });
  });

  describe('markAllRead (#3929)', () => {
    it('marks the caller rows read in the active chapter, passing the screens through', async () => {
      const answer = { read_at: '2026-11-09T22:00:00.000Z', updated: 3 };
      notificationService.markNotificationsRead.mockResolvedValue(answer);

      const result = await controller.markAllRead('user-1', 'chapter-1', {
        screens: ['events'],
      });

      expect(notificationService.markNotificationsRead).toHaveBeenCalledWith(
        'user-1',
        'chapter-1',
        { screens: ['events'] },
      );
      expect(result).toEqual(answer);
    });
  });

  describe('listNotifications', () => {
    const action = {
      type: 'service_hours',
      state: 'waiting',
      user_id: 'member-1',
      entry_id: 'entry-1',
      event_id: null,
      answered_by: null,
    };
    const listed = [
      { id: 'notif-1', action },
      { id: 'notif-2', action: null },
    ];

    it("answers the caller's rows in their chapter, each with its action", async () => {
      notificationActions.list.mockResolvedValue(listed as any);

      const result = await controller.listNotifications(
        'user-1',
        'chapter-1',
        {},
      );

      expect(notificationActions.list).toHaveBeenCalledWith(
        'user-1',
        'chapter-1',
        { limit: undefined },
      );
      expect(result).toEqual(listed);
    });

    it('passes the limit through when one is given', async () => {
      notificationActions.list.mockResolvedValue(listed as any);

      await controller.listNotifications('user-1', 'chapter-1', { limit: 10 });

      expect(notificationActions.list).toHaveBeenCalledWith(
        'user-1',
        'chapter-1',
        { limit: 10 },
      );
    });
  });

  describe('markRead', () => {
    it('should call notificationService.markNotificationRead with correct parameters', async () => {
      const userId = 'user-1';
      const id = 'notif-1';
      const chapterId = 'chapter-1';
      const expectedResult = { id, is_read: true };

      notificationService.markNotificationRead.mockResolvedValue(
        expectedResult as any,
      );

      const result = await controller.markRead(userId, id, chapterId);

      expect(notificationService.markNotificationRead).toHaveBeenCalledWith(
        id,
        userId,
        chapterId,
      );
      expect(result).toEqual(expectedResult);
    });
  });

  describe('getPreferences', () => {
    it('should call notificationService.getPreferences with correct parameters', async () => {
      const userId = 'user-1';
      const chapterId = 'chapter-1';
      const expectedResult = [{ id: 'pref-1' }];

      notificationService.getPreferences.mockResolvedValue(
        expectedResult as any,
      );

      const result = await controller.getPreferences(userId, { chapterId });

      expect(notificationService.getPreferences).toHaveBeenCalledWith(
        userId,
        chapterId,
      );
      expect(result).toEqual(expectedResult);
    });
  });

  describe('updatePreference', () => {
    it('should call notificationService.updatePreference with correct parameters', async () => {
      const userId = 'user-1';
      const dto: UpdateNotificationPreferenceDto = {
        chapter_id: 'chapter-1',
        category: 'chat',
        is_enabled: true,
      };
      const expectedResult = { id: 'pref-1', ...dto, user_id: userId };

      notificationService.updatePreference.mockResolvedValue(
        expectedResult as any,
      );

      const result = await controller.updatePreference(userId, dto);

      expect(notificationService.updatePreference).toHaveBeenCalledWith(
        userId,
        dto.chapter_id,
        dto.category,
        dto.is_enabled,
      );
      expect(result).toEqual(expectedResult);
    });
  });

  describe('getSettings', () => {
    it('should call notificationService.getSettings with correct parameters', async () => {
      const userId = 'user-1';
      const expectedResult = {
        quiet_hours_start: null,
        quiet_hours_end: null,
        quiet_hours_tz: null,
        theme: 'system' as const,
        status: 'online' as const,
        status_expires_at: null,
        custom_status: null,
        custom_status_expires_at: null,
        read_receipts: true,
        autoplay_gifs: true,
        shape: 'soft' as const,
        desktop_app_windows: false,
        desktop_app_mac: false,
      };

      notificationService.getSettings.mockResolvedValue(expectedResult);

      const result = await controller.getSettings(userId);

      expect(notificationService.getSettings).toHaveBeenCalledWith(userId);
      expect(result).toEqual(expectedResult);
    });
  });

  describe('updateSettings', () => {
    it('should call notificationService.updateSettings with correct parameters', async () => {
      const userId = 'user-1';
      const dto: UpdateUserSettingsDto = {
        theme: 'dark',
      };
      const expectedResult = {
        quiet_hours_start: null,
        quiet_hours_end: null,
        quiet_hours_tz: null,
        theme: 'dark' as const,
        status: 'online' as const,
        status_expires_at: null,
        custom_status: null,
        custom_status_expires_at: null,
        read_receipts: true,
        autoplay_gifs: true,
        shape: 'soft' as const,
        desktop_app_windows: false,
        desktop_app_mac: false,
      };

      notificationService.updateSettings.mockResolvedValue(expectedResult);

      const result = await controller.updateSettings(userId, dto);

      expect(notificationService.updateSettings).toHaveBeenCalledWith(
        userId,
        dto,
      );
      expect(result).toEqual(expectedResult);
    });
  });
});
