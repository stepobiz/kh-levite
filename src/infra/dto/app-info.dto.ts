import { ApiProperty } from '@nestjs/swagger';

export class AppInfoDto {
  @ApiProperty({ example: 'kh-levite' }) name: string;
  @ApiProperty({ example: '0.10.0' }) version: string;
}
