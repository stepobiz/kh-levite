import { DeviceComponentDto } from 'src/iot/dto/device-component.dto';
import { DeviceMapper } from './device.mapper';
import type { Prisma } from '@prisma/client';

export class DeviceComponentMapper {
  static toCreateInput(deviceId: number, dto: DeviceComponentDto): Prisma.IotDeviceComponentCreateInput {
    const data: Prisma.IotDeviceComponentCreateInput = {
      device: { connect: { id: deviceId } },
    };

    if (dto.componentName !== undefined) data.componentName = dto.componentName;
    if (dto.hardwareAddress !== undefined) data.hardwareAddress = dto.hardwareAddress;

    return data;
  }

  static toUpdateInput(dto: Partial<DeviceComponentDto>): Prisma.IotDeviceComponentUpdateInput {
    const data: Prisma.IotDeviceComponentUpdateInput = {};
    if (dto.componentName !== undefined) data.componentName = dto.componentName;
    if (dto.hardwareAddress !== undefined) data.hardwareAddress = dto.hardwareAddress;
    return data;
  }

  static toDto(entity: any): DeviceComponentDto {
    return {
      id: entity.id,
      deviceId: entity.deviceId,
      componentName: entity.componentName,
      hardwareAddress: entity.hardwareAddress,
      createdAt: entity.createdAt,
      device: entity.device ? DeviceMapper.toDto(entity.device) : undefined,
      linkedNodes: (entity.auenNodes ?? []).map((n: { id: number; code: string | null; description: string | null }) => ({ id: n.id, code: n.code, description: n.description })),
    };
  }
}
