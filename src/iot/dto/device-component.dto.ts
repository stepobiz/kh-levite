import { ApiHideProperty, ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString } from 'class-validator';
import { DeviceDto } from './device.dto';

export class LinkedNodeDto {
	@ApiProperty({ description: 'AutoEngine node id' })
	id!: number;

	@ApiProperty({ type: String, nullable: true, description: 'Node code' })
	code!: string | null;

	@ApiProperty({ type: String, nullable: true, description: 'Node description' })
	description!: string | null;
}

export class DeviceComponentDto {
	@ApiPropertyOptional({ description: 'Unique identifier of the component' })
	id?: number;

	@ApiPropertyOptional({ description: 'ID of the related device' })
	@IsOptional()
	@IsInt()
	deviceId?: number;

	@ApiHideProperty()
	device?: DeviceDto;

	@ApiPropertyOptional({ type: () => LinkedNodeDto, isArray: true, readOnly: true, description: 'Read-only: AutoEngine nodes linked to this component (0..N — exclusive-category nodes are limited to 1, in_sensor can share)' })
	linkedNodes?: LinkedNodeDto[];

	@ApiPropertyOptional({ description: 'Component name' })
	@IsOptional()
	@IsString()
	componentName?: string;

	@ApiPropertyOptional({ description: 'Hardware address of the component' })
	@IsOptional()
	@IsString()
	hardwareAddress?: string;

	@ApiPropertyOptional()
	@IsOptional()
	createdAt?: Date;
}
