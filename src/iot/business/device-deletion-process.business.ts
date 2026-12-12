import { Injectable, NotFoundException } from '@nestjs/common';
import { DeviceBusiness } from './entity/device.business';
import { DeviceComponentBusiness } from './entity/device-component.business';

export type ComponentDeletionHook = (componentIds: number[]) => Promise<void>;

// IoT cannot depend on the modules that reference its components (dependency goes the other way):
// those modules register a hook here at startup. Hooks run before the delete, so a hook failure
// aborts it and no reference is ever left pointing to a missing component.
@Injectable()
export class DeviceDeletionProcessBusiness {
  private readonly componentDeletionHooks: ComponentDeletionHook[] = [];

  constructor(
    private readonly deviceBusiness: DeviceBusiness,
    private readonly componentBusiness: DeviceComponentBusiness,
  ) {}

  registerComponentDeletionHook(hook: ComponentDeletionHook): void {
    this.componentDeletionHooks.push(hook);
  }

  async deleteComponent(id: number, deviceId?: number): Promise<void> {
    if (deviceId !== undefined) {
      await this.componentBusiness.findByIdOnDevice(deviceId, id);
    } else if (!(await this.componentBusiness.findById(id))) {
      throw new NotFoundException(`DeviceComponent ${id} not found`);
    }
    await this.runComponentDeletionHooks([id]);
    await this.componentBusiness.delete(id);
  }

  async deleteDevice(id: number): Promise<void> {
    if (!(await this.deviceBusiness.findById(id))) throw new NotFoundException(`Device ${id} not found`);
    const components = await this.componentBusiness.findAllByDevice(id);
    await this.runComponentDeletionHooks(components.map(c => c.id!));
    await this.deviceBusiness.delete(id);
  }

  private async runComponentDeletionHooks(componentIds: number[]): Promise<void> {
    if (componentIds.length === 0) return;
    for (const hook of this.componentDeletionHooks) {
      await hook(componentIds);
    }
  }
}
