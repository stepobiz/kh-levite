import { Injectable, NotFoundException } from '@nestjs/common';
import { DeviceComponentDto } from 'src/iot/dto/device-component.dto';
import { DeviceComponentRepository } from './device-component.repository';
import { DeviceComponentMapper } from './device-component.mapper';
import { ProcessorComponentView } from 'src/iot/dto/processor-component-view';
import { TelemetryLogRepository } from './telemetry-log.repository';

@Injectable()
export class DeviceComponentBusiness {
  constructor(
    private readonly repository: DeviceComponentRepository,
    private readonly telemetryLogRepository: TelemetryLogRepository,
  ) {}

  async create(deviceId: number, dto: DeviceComponentDto): Promise<DeviceComponentDto> {
    const entity = await this.repository.create(DeviceComponentMapper.toCreateInput(deviceId, dto));
    return DeviceComponentMapper.toDto(entity);
  }

  async findAll(): Promise<DeviceComponentDto[]> {
    const list = await this.repository.findAll();
    return list.map(DeviceComponentMapper.toDto);
  }

  async findAllForProcessor(): Promise<ProcessorComponentView[]> {
    const list = await this.repository.findAll();
    return list.map(entity => ({
      ...DeviceComponentMapper.toDto(entity),
      nextValue: entity.nextValue ?? null,
      nextValueUpdatedAt: entity.nextValueUpdatedAt ?? null,
    }));
  }

  async findAllByDevice(deviceId: number): Promise<DeviceComponentDto[]> {
    const list = await this.repository.findAllByDevice(deviceId);
    return list.map(DeviceComponentMapper.toDto);
  }

  async findById(id: number): Promise<DeviceComponentDto | null> {
    const entity = await this.repository.findById(id);
    return entity ? DeviceComponentMapper.toDto(entity) : null;
  }

  async findByIdWithNextValue(id: number): Promise<ProcessorComponentView | null> {
    const entity = await this.repository.findById(id);
    if (!entity) return null;
    return {
      ...DeviceComponentMapper.toDto(entity),
      nextValue: entity.nextValue ?? null,
      nextValueUpdatedAt: entity.nextValueUpdatedAt ?? null,
    };
  }

  async update(id: number, dto: DeviceComponentDto): Promise<DeviceComponentDto> {
    const entity = await this.repository.update(id, DeviceComponentMapper.toUpdateInput(dto));
    return DeviceComponentMapper.toDto(entity);
  }

  async setNextValue(id: number, value: string | null): Promise<DeviceComponentDto> {
    const entity = await this.repository.setNextValue(id, value);
    return DeviceComponentMapper.toDto(entity);
  }

  async delete(id: number): Promise<void> {
    if (!(await this.repository.findById(id))) throw new NotFoundException(`DeviceComponent ${id} not found`);
    await this.telemetryLogRepository.deleteByComponentId(id);
    await this.repository.delete(id);
  }
}