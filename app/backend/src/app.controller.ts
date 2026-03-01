import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { DataSource } from 'typeorm';
import { Public } from './common/decorators/public.decorator';
import { ApiEnvelopeResponse } from './common/decorators/api-envelope.decorator';
import { HealthResponseDto } from './common/dto/health-response.dto';

@ApiTags('Health')
@Controller('health')
export class AppController {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
  ) {}

  @Public()
  @SkipThrottle()
  @Get()
  @ApiOperation({ summary: 'Liveness/readiness check (database + cache)' })
  @ApiEnvelopeResponse(HealthResponseDto)
  async checkHealth(): Promise<HealthResponseDto> {
    const [database, cache] = await Promise.all([this.checkDatabase(), this.checkCache()]);
    const result: HealthResponseDto = {
      status: database && cache ? 'ok' : 'error',
      database: database ? 'up' : 'down',
      cache: cache ? 'up' : 'down',
      uptime: process.uptime(),
    };
    if (result.status !== 'ok') throw new ServiceUnavailableException(result);
    return result;
  }

  private async checkDatabase(): Promise<boolean> {
    try {
      await this.dataSource.query('SELECT 1');
      return true;
    } catch {
      return false;
    }
  }

  private async checkCache(): Promise<boolean> {
    try {
      await this.cache.set('health:ping', 'pong', 5_000);
      return (await this.cache.get('health:ping')) === 'pong';
    } catch {
      return false;
    }
  }
}
