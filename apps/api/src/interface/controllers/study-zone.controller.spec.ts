import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants';
import { SystemPermissions } from '#domain/constants/permissions';
import { REQUIRED_MODULE_KEY } from '../decorators/module.decorator';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { ChapterGuard } from '../guards/chapter.guard';
import { PermissionsGuard } from '../guards/permissions.guard';
import { SupabaseAuthGuard } from '../guards/supabase-auth.guard';
import { StudyZoneController } from './study-zone.controller';

describe('StudyZoneController', () => {
  it('has no zone to offer an old build, whatever the chapter’s modules are', () => {
    expect(new StudyZoneController().list()).toEqual([]);
    expect(Reflect.getMetadata(PATH_METADATA, StudyZoneController)).toBe(
      'geofences',
    );
    // With no module gate it answers the empty list, not a refusal an old
    // build would show as an error.
    expect(Reflect.hasMetadata(REQUIRED_MODULE_KEY, StudyZoneController)).toBe(
      false,
    );
  });

  it('is still a member’s read, and the only route left', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, StudyZoneController)).toEqual([
      SupabaseAuthGuard,
      ChapterGuard,
      PermissionsGuard,
    ]);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, StudyZoneController)).toEqual([
      SystemPermissions.MEMBERS_VIEW,
    ]);
    const routes = Object.getOwnPropertyNames(
      StudyZoneController.prototype,
    ).filter((name) =>
      Reflect.hasMetadata(
        METHOD_METADATA,
        Object.getOwnPropertyDescriptor(StudyZoneController.prototype, name)!
          .value as object,
      ),
    );
    expect(routes).toEqual(['list']);
  });
});
