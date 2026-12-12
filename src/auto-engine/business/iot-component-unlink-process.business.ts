import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { NodeBusiness } from './entity/node.business';
import { DeviceDeletionProcessBusiness } from 'src/iot/business/device-deletion-process.business';

@Injectable()
export class IotComponentUnlinkProcessBusiness implements OnModuleInit {
  private readonly logger = new Logger(IotComponentUnlinkProcessBusiness.name);

  constructor(
    private readonly nodeBusiness: NodeBusiness,
    private readonly deviceDeletionBusiness: DeviceDeletionProcessBusiness,
  ) {}

  onModuleInit(): void {
    this.deviceDeletionBusiness.registerComponentDeletionHook(ids => this.unlink(ids));
  }

  async unlink(componentIds: number[]): Promise<void> {
    const count = await this.nodeBusiness.unlinkIotComponents(componentIds);
    if (count > 0) this.logger.log(`Unlinked ${count} node(s) from deleted IoT component(s) ${componentIds.join(', ')}`);
  }
}
