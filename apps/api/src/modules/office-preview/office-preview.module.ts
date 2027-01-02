import { Module } from '@nestjs/common';
import { OfficePreviewService } from '../../application/services/office-preview.service';
import { OFFICE_CONVERTER } from '#domain/adapters/office-converter.interface';
import { STORAGE_PROVIDER } from '#domain/adapters/storage.interface';
import { OfficeConverterClient } from '../../infrastructure/google/office-converter.client';
import { SupabaseStorageService } from '../../infrastructure/storage/supabase-storage.service';
import { officeConverterUrl } from '../../config/office-converter-config';

/**
 * Import this rather than providing `OfficePreviewService` again: its queue
 * holds the whole API to what the converter runs at once.
 */
@Module({
  providers: [
    OfficePreviewService,
    {
      provide: OFFICE_CONVERTER,
      useFactory: () => {
        const url = officeConverterUrl();
        return url ? new OfficeConverterClient(url) : null;
      },
    },
    { provide: STORAGE_PROVIDER, useClass: SupabaseStorageService },
  ],
  exports: [OfficePreviewService],
})
export class OfficePreviewModule {}
