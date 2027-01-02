import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';
import {
  DRIVE_ACCESS_PROBLEMS,
  type ChapterDriveAccessProblem,
} from '#domain/entities/chapter-drive-access.entity';
import { DRIVE_ACCESS_STATES } from '../../application/services/google-drive/google-drive-access.service';

const PROBLEMS =
  'What stops Frapp, null when nothing does: `make_editor` (Frapp is only a Viewer on the folder), `shared_drive` (the folder is in a shared drive), `no_access` (Frapp can’t see the folder), `folder` (Google refuses one folder and the rest match), `nobody` (no one in the chapter has a Google account Frapp knows), `waiting` (the folder is still being copied) or `google` (Google isn’t answering; Frapp keeps trying).';

/** Someone who sees a folder in Frapp and has no Google account for Drive. */
export class GoogleDriveAccessNoAccountDto {
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  user_id: string | null;
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  role_id: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Their highest role, or the role whose email it is',
  })
  role_name: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The address Google won’t share with, most often because it is no Google account',
  })
  address: string | null;
}

/** Whether who can open a chapter's Drive folders follows Frapp (#6598). */
export class GoogleDriveAccessDto {
  @ApiProperty({
    enum: DRIVE_ACCESS_STATES,
    description:
      '`review` while an officer looks at who would lose access; nothing has changed in Drive yet.',
  })
  state: (typeof DRIVE_ACCESS_STATES)[number];
  @ApiProperty({
    description: 'Whether Frapp is changing who can open folders now',
  })
  updating: boolean;
  @ApiProperty({ description: 'Folders that are read, or already match' })
  folders_done: number;
  @ApiProperty() folders_total: number;
  @ApiProperty({
    type: String,
    nullable: true,
    format: 'date-time',
    description: 'When every folder last matched Frapp. Null before that.',
  })
  checked_at: string | null;
  @ApiProperty({
    enum: DRIVE_ACCESS_PROBLEMS,
    enumName: 'GoogleDriveAccessProblem',
    nullable: true,
    description: PROBLEMS,
  })
  problem: ChapterDriveAccessProblem | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The folder Google refuses, for `folder`. Null too when the caller can’t see it.',
  })
  problem_folder: string | null;
  @ApiProperty({
    type: [GoogleDriveAccessNoAccountDto],
    description:
      'Members and roles whose only address Google won’t share with, so they open nothing in Drive',
  })
  refused: GoogleDriveAccessNoAccountDto[];
}

export class GoogleDriveAccessFolderDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({
    description: 'Its path below the connected folder, as Documents shows it',
  })
  name: string;
  @ApiProperty({
    enum: ['reader', 'writer'],
    description: 'Can view, or can edit',
  })
  can: 'reader' | 'writer';
}

const LOSING_KINDS = [
  'member',
  'role',
  'account',
  'group',
  'domain',
  'link',
] as const;

/** One person, group or link that would lose access in Drive. */
export class GoogleDriveAccessLosingDto {
  @ApiProperty({
    enum: LOSING_KINDS,
    description:
      '`account` is a Google account nobody in the chapter signs in with; `link` is anyone with the link.',
  })
  kind: (typeof LOSING_KINDS)[number];
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  user_id: string | null;
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'The role whose email it is',
  })
  role_id: string | null;
  @ApiProperty({ type: String, nullable: true })
  role_name: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The address Google lists; null for a link',
  })
  address: string | null;
  @ApiProperty({ description: 'Loses every folder' })
  every_folder: boolean;
  @ApiProperty({
    type: [GoogleDriveAccessFolderDto],
    description:
      'Folders they can’t open any more, without those inside one of them',
  })
  folders: GoogleDriveAccessFolderDto[];
  @ApiProperty({
    type: [GoogleDriveAccessFolderDto],
    description: 'Folders they can still open and no longer change',
  })
  view_only: GoogleDriveAccessFolderDto[];
}

/** The folders a role, a pledge class or everyone would be able to open. */
export class GoogleDriveAccessGettingDto {
  @ApiProperty({ enum: ['role', 'group', 'everyone'] })
  kind: 'role' | 'group' | 'everyone';
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'The role’s or pledge class’s id; null for everyone',
  })
  id: string | null;
  @ApiProperty() name: string;
  @ApiProperty({ type: String, nullable: true }) color: string | null;
  @ApiProperty({
    type: [String],
    description: 'The members who get a folder they can’t open now',
  })
  user_ids: string[];
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The role’s own email, when it gets one',
  })
  email: string | null;
  @ApiProperty() every_folder: boolean;
  @ApiProperty({ type: [GoogleDriveAccessFolderDto] })
  folders: GoogleDriveAccessFolderDto[];
}

export class GoogleDriveAccessReviewDto {
  @ApiProperty({
    description: 'False while folders are being read; the lists are then empty',
  })
  ready: boolean;
  @ApiProperty() folders_done: number;
  @ApiProperty() folders_total: number;
  @ApiProperty({
    enum: DRIVE_ACCESS_PROBLEMS,
    enumName: 'GoogleDriveAccessProblem',
    nullable: true,
    description: PROBLEMS,
  })
  problem: ChapterDriveAccessProblem | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Sent back to turn access on, so it does only what these lists say. Null until ready.',
  })
  seen: string | null;
  @ApiProperty({ type: [GoogleDriveAccessLosingDto] })
  losing: GoogleDriveAccessLosingDto[];
  @ApiProperty({ type: [GoogleDriveAccessGettingDto] })
  getting: GoogleDriveAccessGettingDto[];
  @ApiProperty({ type: [GoogleDriveAccessNoAccountDto] })
  no_account: GoogleDriveAccessNoAccountDto[];
}

export class TurnOnGoogleDriveAccessDto {
  @ApiProperty({ description: 'The review’s `seen`' })
  @IsString()
  @Matches(/^[0-9a-f]{32}$/)
  seen: string;
}
