import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  deriveChapterPalette,
  HOUSE_SEED,
  readChapterAccent,
} from '@repo/chapter-theme';
import { memberViewVocabulary, vocab } from '@repo/org-archetypes';
import {
  chapterInitials,
  INTEREST_FORM_REFUSAL,
  INTEREST_FORM_SETTINGS_COPY,
  interestFormLabelName,
  interestFormScanLine,
  interestFormShownLink,
} from '@repo/validation';
import {
  SIGN_UP_PAGE_RENDERER,
  type ISignUpPageRenderer,
} from '#domain/adapters/pdf.interface';
import {
  STORAGE_PROVIDER,
  type IStorageProvider,
} from '#domain/adapters/storage.interface';
import { ConflictError, NotFoundError } from '#domain/errors/domain-error';
import {
  CHAPTER_REPOSITORY,
  type IChapterRepository,
} from '#domain/repositories/chapter.repository.interface';
import { chapterCardMarkText } from '#domain/utils/chapter-card-mark';
import { resolveAppOrigin } from '../../infrastructure/email/invite-link.util';
import { loadChapterLogo, storeChapterPdf } from './chapter-pdf';
import { InterestFormService } from './interest-form.service';

/** A page made to print: a link that shows it, for an hour. */
export interface SignUpPageLink {
  url: string;
  expires_at: string;
}

/**
 * The letter page a chapter prints for its sign-up form
 * (`spec/behavior/ifc-recruitment.md` § The code on paper): one code, the
 * chapter's photo in its middle. Made when it is asked for, so it always
 * carries the name, color, photo and link the chapter has now.
 */
@Injectable()
export class SignUpPageService {
  private readonly logger = new Logger(SignUpPageService.name);

  constructor(
    private readonly forms: InterestFormService,
    @Inject(CHAPTER_REPOSITORY) private readonly chapters: IChapterRepository,
    @Inject(STORAGE_PROVIDER) private readonly storage: IStorageProvider,
    @Inject(SIGN_UP_PAGE_RENDERER)
    private readonly renderer: ISignUpPageRenderer,
    private readonly config: ConfigService,
  ) {}

  /** The page for one of the form's codes, or for the form's own link. */
  async make(
    chapterId: string,
    actor: string,
    labelId: string | null,
  ): Promise<SignUpPageLink> {
    const [chapter, { form, labels }] = await Promise.all([
      this.chapters.findById(chapterId),
      this.forms.getSettings(chapterId, actor),
    ]);
    if (!chapter) throw new NotFoundError('Chapter not found');
    if (!form) {
      throw new ConflictError({
        code: INTEREST_FORM_REFUSAL.notOffered,
        message: INTEREST_FORM_SETTINGS_COPY.nphc,
      });
    }
    const label = labels.find(({ id }) => id === labelId) ?? null;
    if (labelId !== null && !label) throw new NotFoundError('No such QR code');

    const url = `${resolveAppOrigin(this.config)}${(label ?? form).path}`;
    const bytes = await this.renderer.render({
      chapterName: chapter.name,
      school: chapter.university,
      line: interestFormScanLine(
        vocab('recruitment', memberViewVocabulary(chapter)),
      ),
      url,
      link: interestFormShownLink(url),
      place: label ? interestFormLabelName(label.label) : null,
      // Frapp's gold until the chapter picks its own, as the apps draw it.
      accent:
        readChapterAccent(chapter.theme_palette) ??
        readChapterAccent(deriveChapterPalette(HOUSE_SEED).palette)!,
      mark: {
        letters: chapterCardMarkText(chapter) ?? chapterInitials(chapter.name),
        logo: await loadChapterLogo(
          this.storage,
          this.logger,
          chapter.logo_path,
        ),
      },
    });
    const stored = await storeChapterPdf(
      this.storage,
      chapterId,
      { kind: 'sign-up-page', bytes },
      new Date(),
    );
    return { url: stored.url, expires_at: stored.expires_at };
  }
}
