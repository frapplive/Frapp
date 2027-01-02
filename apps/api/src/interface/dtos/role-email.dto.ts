import { ApiProperty } from '@nestjs/swagger';

/** A role's email (#6598). */
export class RoleEmailDto {
  @ApiProperty({ format: 'uuid' }) role_id: string;
  @ApiProperty() email: string;
  @ApiProperty({
    description:
      'False once Google said the address is no Google account, so it opens nothing in Drive',
  })
  google_account: boolean;
}

export class RoleEmailsDto {
  @ApiProperty({
    description:
      'Whether roles can have an email here: once the chapter has connected a Google Drive folder',
  })
  offered: boolean;
  @ApiProperty({ type: [RoleEmailDto] })
  emails: RoleEmailDto[];
}
