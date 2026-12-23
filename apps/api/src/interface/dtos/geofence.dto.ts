import { ApiProperty } from '@nestjs/swagger';
import { IsNumber } from 'class-validator';

/** One corner of an event's check-in zone. */
export class GeofenceCoordinateDto {
  @ApiProperty()
  @IsNumber()
  lat: number;

  @ApiProperty()
  @IsNumber()
  lng: number;
}
