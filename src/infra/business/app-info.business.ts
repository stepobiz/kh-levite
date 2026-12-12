import { Injectable } from '@nestjs/common';
import { existsSync, readFileSync } from 'fs';
import { dirname, join } from 'path';
import { AppInfoDto } from '../dto/app-info.dto';

const APP_NAME = 'kh-levite';

@Injectable()
export class AppInfoBusiness {
  private readonly info: AppInfoDto = AppInfoBusiness.load();

  getInfo(): AppInfoDto {
    return { ...this.info };
  }

  // Walks up from the compiled file instead of a fixed relative path: the depth of
  // dist/ depends on tsc's computed rootDir, and package.json is not inside dist/.
  private static load(): AppInfoDto {
    let dir = __dirname;
    while (true) {
      const candidate = join(dir, 'package.json');
      if (existsSync(candidate)) {
        const pkg = JSON.parse(readFileSync(candidate, 'utf8'));
        if (pkg.name === APP_NAME) return { name: pkg.name, version: pkg.version };
      }
      const parent = dirname(dir);
      if (parent === dir) throw new Error(`package.json of ${APP_NAME} not found above ${__dirname}`);
      dir = parent;
    }
  }
}
