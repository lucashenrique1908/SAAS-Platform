import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { resolve } from 'node:path';
import { FILE_STORAGE, LocalFileStorage } from './file-storage.js';
import { PrivateObjectStorage } from './object-storage.js';
import { shouldLoadLocalEnvFile } from '../config/env.validation.js';

@Module({
  providers: [
    {
      provide: FILE_STORAGE,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        if (!shouldLoadLocalEnvFile(process.env.NODE_ENV)) {
          return new PrivateObjectStorage(
            config.getOrThrow<string>('PRIVATE_STORAGE_ENDPOINT'),
            config.getOrThrow<string>('PRIVATE_STORAGE_TOKEN'),
          );
        }
        return new LocalFileStorage(
          config.get<string>('WORKSPACE_UPLOAD_DIR') ??
            config.get<string>('DEVELOPER_UPLOAD_DIR') ??
            resolve(process.cwd(), 'var/developer-uploads'),
        );
      },
    },
  ],
  exports: [FILE_STORAGE],
})
export class DocumentsModule {}
