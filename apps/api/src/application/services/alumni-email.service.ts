import { Inject, Injectable } from '@nestjs/common';
import { SystemRoleKeys } from '#domain/constants/permissions';
import type { User } from '#domain/entities/user.entity';
import { DomainError, type DomainErrorBody } from '#domain/errors/domain-error';
import {
  MEMBER_REPOSITORY,
  type IMemberRepository,
} from '#domain/repositories/member.repository.interface';
import {
  ROLE_REPOSITORY,
  type IRoleRepository,
} from '#domain/repositories/role.repository.interface';
import {
  USER_REPOSITORY,
  type IUserRepository,
} from '#domain/repositories/user.repository.interface';
import { ContactEmailService } from './contact-email.service';
import type { SentSchoolCode } from './school.service';

/**
 * "Email after graduation" (#8922), for the apps built before contact emails
 * replaced it (#8944): stable's web app and phone until the next Promote. It
 * goes with its three routes (#8949).
 *
 * That setting promises the address shows only once the person is an
 * alumnus. So an alumnus's becomes their preferred contact email, and anyone
 * else's is kept in `users.alumni_email`, which no chapter reads.
 */
@Injectable()
export class AlumniEmailService {
  constructor(
    private readonly contactEmails: ContactEmailService,
    @Inject(USER_REPOSITORY) private readonly users: IUserRepository,
    @Inject(MEMBER_REPOSITORY) private readonly members: IMemberRepository,
    @Inject(ROLE_REPOSITORY) private readonly roles: IRoleRepository,
  ) {}

  sendCode(
    userId: string,
    email: string,
    ip: string | undefined,
  ): Promise<SentSchoolCode> {
    return inItsOwnCodes(this.contactEmails.sendCode(userId, email, ip));
  }

  /** The address those apps show as this setting. */
  async shown(user: User): Promise<string | null> {
    // Almost nobody has either, so almost nobody costs the reads.
    if (!user.alumni_email && !user.contact_email) return null;
    const alumnus = await this.isAlumnus(user.id);
    return (alumnus ? user.contact_email : user.alumni_email) ?? null;
  }

  async confirmCode(
    userId: string,
    code: string,
  ): Promise<{ alumni_email: string }> {
    if (!(await this.isAlumnus(userId))) {
      const email = await inItsOwnCodes(
        this.contactEmails.proveCode(userId, code),
      );
      await this.users.update(userId, { alumni_email: email });
      return { alumni_email: email };
    }
    const before = (await this.users.findById(userId))?.contact_email;
    const { contact_emails } = await inItsOwnCodes(
      this.contactEmails.confirmCode(userId, code),
    );
    // The newest is last. Changing it replaces the one it held.
    const email = contact_emails[contact_emails.length - 1];
    await this.contactEmails.prefer(userId, email);
    if (before && before !== email)
      await this.contactEmails.remove(userId, before);
    return { alumni_email: email };
  }

  /** Takes off what {@link shown} answers. Repeating it changes nothing. */
  async remove(userId: string): Promise<void> {
    const user = await this.users.findById(userId);
    if (user?.contact_email && (await this.isAlumnus(userId))) {
      await this.contactEmails.remove(userId, user.contact_email);
    }
    if (user?.alumni_email) {
      await this.users.update(userId, { alumni_email: null });
    }
  }

  private async isAlumnus(userId: string): Promise<boolean> {
    const members = await this.members.findByUser(userId);
    const roles = await this.roles.findByIds([
      ...new Set(members.flatMap((member) => member.role_ids)),
    ]);
    return roles.some((role) => role.system_key === SystemRoleKeys.ALUMNI);
  }
}

/** Those apps say a refusal beside the field only when its code is theirs. */
async function inItsOwnCodes<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof DomainError) {
      const body = error.getResponse() as { code?: unknown };
      if (
        typeof body.code === 'string' &&
        body.code.startsWith('contact_email.')
      ) {
        const Refusal = error.constructor as new (
          body: DomainErrorBody,
          options: { cause: unknown },
        ) => DomainError;
        throw new Refusal(
          {
            ...body,
            code: body.code.replace('contact_email.', 'alumni_email.'),
          },
          { cause: error },
        );
      }
    }
    throw error;
  }
}
