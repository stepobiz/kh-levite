import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString } from 'class-validator';

export class AttributeTypeDto {
  @ApiPropertyOptional()
  id?: number;

  @ApiProperty({ description: 'Code used in logic engine (e.g. delay_from_child)' })
  @IsOptional()
  @IsString()
  code?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ description: 'Value type: string | number | boolean | auen_node | select' })
  @IsOptional()
  @IsString()
  dataType?: string;

  @ApiPropertyOptional({ description: 'JSON array [{value, label}]. Only for dataType=select.' })
  @IsOptional()
  @IsString()
  options?: string;

  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Parent attribute type id (one level only). null = root attribute. A child attribute can be set on a node only if the parent is set.' })
  @IsOptional()
  @IsInt()
  parentId?: number | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'Output only — code of the parent attribute type' })
  parentCode?: string | null;
}
