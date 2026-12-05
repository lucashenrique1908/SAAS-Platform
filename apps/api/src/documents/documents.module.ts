import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { resolve } from 'node:path';
import { FILE_STORAGE, LocalFileStorage } from './file-storage.js';

@Module({
  providers: [
    {
      provide: FILE_STORAGE,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new LocalFileStorage(
          config.get<string>('WORKSPACE_UPLOAD_DIR') ??
            config.get<string>('DEVELOPER_UPLOAD_DIR') ??
            resolve(process.cwd(), 'var/developer-uploads'),
        ),
    },
  ],
  exports: [FILE_STORAGE],
})
export class DocumentsModule {}
