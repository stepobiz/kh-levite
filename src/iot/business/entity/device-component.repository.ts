import { Injectable } from '@nestjs/common';
import { Prisma, IotDeviceComponent } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class DeviceComponentRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: Prisma.IotDeviceComponentCreateInput) {
    return this.prisma.iotDeviceComponent.create({ data });
  }

  findAll() {
    return this.prisma.iotDeviceComponent.findMany({
      include: { device: { include: { params: true } }, auenNodes: { select: { id: true, code: true, description: true } } },
    });
  }

  findAllByDevice(deviceId: number) {
    return this.prisma.iotDeviceComponent.findMany({
      where: { deviceId },
      include: { device: { include: { params: true } }, auenNodes: { select: { id: true, code: true, description: true } } },
    });
  }

  findById(id: number) {
    return this.prisma.iotDeviceComponent.findUnique({
      where: { id },
      include: { device: { include: { params: true } }, auenNodes: { select: { id: true, code: true, description: true } } },
    });
  }

  update(id: number, data: Prisma.IotDeviceComponentUpdateInput) {
    return this.prisma.iotDeviceComponent.update({
      where: { id },
      data,
      include: { device: { include: { params: true } }, auenNodes: { select: { id: true, code: true, description: true } } },
    });
  }

  setNextValue(id: number, value: string | null) {
    return this.prisma.iotDeviceComponent.update({
      where: { id },
      data: {
        nextValue: value,
        nextValueUpdatedAt: value !== null ? new Date() : null,
      },
    });
  }

  delete(id: number) {
    return this.prisma.iotDeviceComponent.delete({ where: { id } });
  }

  deleteByDeviceId(deviceId: number) {
    return this.prisma.iotDeviceComponent.deleteMany({ where: { deviceId } });
  }
}