import {
  Controller,
  Get,
  Header,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Public } from './auth/decorators/public.decorator.js';
@Controller('health')
@Public()
export class HealthController {
  constructor(private readonly data: DataSource) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  async check() {
    try {
      await this.data.query('SELECT 1');
      return { status: 'ok' };
    } catch {
      throw new ServiceUnavailableException('Unavailable');
    }
  }
}
