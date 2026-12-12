import { Module } from '@nestjs/common';
import { DeviceController } from 'src/iot/web/rest/device.controller';
import { DeviceBusiness } from 'src/iot/business/entity/device.business';
import { DeviceRepository } from 'src/iot/business/entity/device.repository';
import { ComponentController } from 'src/iot/web/rest/component.controller';
import { ComponentsFlatController } from 'src/iot/web/rest/components-flat.controller';
import { DeviceComponentBusiness } from 'src/iot/business/entity/device-component.business';
import { DeviceComponentRepository } from 'src/iot/business/entity/device-component.repository';
import { TelemetryLogController } from 'src/iot/web/rest/telemetry-log.controller';
import { TelemetryLogBusiness } from 'src/iot/business/entity/telemetry-log.business';
import { TelemetryLogRepository } from 'src/iot/business/entity/telemetry-log.repository';
import { TelemetryPollingBusiness } from './business/telemetry-polling.business';
import { TelemetryCronService } from './process/telemetry-cron.service';
import { MqttIngestionProcess } from './process/mqtt-ingestion.process';
import { DriverController } from 'src/iot/web/rest/driver.controller';
import { DriverBusiness } from 'src/iot/business/driver.business';
import { DeviceDeletionProcessBusiness } from 'src/iot/business/device-deletion-process.business';
import { RealtimeModule } from 'src/realtime/realtime.module';
import { InfraModule } from 'src/infra/infra.module';
import { PrismaModule } from 'src/prisma/prisma.module';

@Module({
  imports: [
    RealtimeModule,
    PrismaModule,
    InfraModule,
  ],
  controllers: [
    DeviceController,
    ComponentController,
    ComponentsFlatController,
    TelemetryLogController,
    DriverController,
  ],
  providers: [
    DeviceBusiness,
    DeviceRepository,
    DeviceComponentBusiness,
    DeviceComponentRepository,
    TelemetryLogBusiness,
    TelemetryLogRepository,
    TelemetryPollingBusiness,
    TelemetryCronService,
    MqttIngestionProcess,
    DriverBusiness,
    DeviceDeletionProcessBusiness,
  ],
  exports: [DeviceComponentBusiness, TelemetryLogBusiness, DeviceDeletionProcessBusiness],
})
export class IotModule {}
