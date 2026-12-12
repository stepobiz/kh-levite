import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AppInfoBusiness } from '../../business/app-info.business';
import { AppInfoDto } from '../../dto/app-info.dto';

@ApiTags('Info')
@Controller('info')
export class AppInfoController {
  constructor(private readonly business: AppInfoBusiness) {}

  @Get()
  @ApiOperation({ summary: 'Application name and version (from package.json)' })
  @ApiOkResponse({ type: AppInfoDto })
  getInfo(): AppInfoDto {
    return this.business.getInfo();
  }
}
