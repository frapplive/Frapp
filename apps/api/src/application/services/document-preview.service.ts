import { Inject, Injectable } from '@nestjs/common';
import { officeFileType } from '@repo/validation';
import { DOCUMENTS_BUCKET } from '#domain/constants/storage';
import { isDocumentFile } from '#domain/entities/chapter-document.entity';
import {
  CHAPTER_DOCUMENT_REPOSITORY,
  type IChapterDocumentRepository,
} from '#domain/repositories/chapter-document.repository.interface';
import { ChapterDocumentService } from './chapter-document.service';
import {
  OfficePreviewService,
  type OfficePreview,
} from './office-preview.service';

/** Opens a chapter document's PDF copy for a member who can see the document. */
@Injectable()
export class DocumentPreviewService {
  constructor(
    private readonly documents: ChapterDocumentService,
    @Inject(CHAPTER_DOCUMENT_REPOSITORY)
    private readonly documentRepo: IChapterDocumentRepository,
    private readonly previews: OfficePreviewService,
  ) {}

  async open(
    id: string,
    chapterId: string,
    userId: string,
  ): Promise<OfficePreview> {
    const document = await this.documents.visibleDocument(
      id,
      chapterId,
      userId,
    );
    if (!isDocumentFile(document)) return { state: 'none', url: null };
    const storagePath = document.storage_path;
    return this.previews.open({
      bucket: DOCUMENTS_BUCKET,
      storagePath,
      type: officeFileType(document),
      label: `Document ${id}`,
      stillThere: async () =>
        (await this.documentRepo.findById(id, chapterId))?.storage_path ===
        storagePath,
    });
  }
}
