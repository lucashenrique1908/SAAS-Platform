import {
  Body,
  Catch,
  Logger,
  UseFilters,
  type ArgumentsHost,
  type DynamicModule,
  type ExceptionFilter,
  type ModuleMetadata,
  type Type,
  Controller,
  Get,
  Header,
  Module,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { QueryFailedError } from 'typeorm';
import type { Response } from 'express';
import { RequireOrganizationRoles } from '../auth/decorators/authorization.decorator.js';
import { Public } from '../auth/decorators/public.decorator.js';
import { OrganizationAccessGuard } from '../auth/guards/organization-access.guard.js';
import { Organization } from '../organizations/organization.entity.js';
import { OrganizationMembership } from '../organizations/organization-membership.entity.js';
import {
  PublicBookingCancelDto,
  PublicBookingCombinationDto,
  PublicBookingCreateDto,
  PublicBookingContactDto,
  PublicBookingVerifyDto,
  PublicBookingRecoveryDto,
  PublicBookingRescheduleDto,
  PublicBookingSettingsDto,
  PublicBookingSlotDto,
  PublicBookingTokenDto,
} from './public-booking.dto.js';
import { BOOKING_SOURCES, type BookingSource } from './booking-source.js';
import { PublicBookingService } from './public-booking.service.js';

import { BookingDelivery } from './booking-delivery.js';
import {
  PublicBookingIdentityService,
  PublicBookingVerificationProvider,
  SimulatedPublicBookingVerificationProvider,
} from './public-booking-identity.service.js';

@Catch(QueryFailedError)
class PublicBookingDatabaseFilter implements ExceptionFilter<QueryFailedError> {
  private readonly logger = new Logger(PublicBookingDatabaseFilter.name);

  catch(error: QueryFailedError, host: ArgumentsHost) {
    const driver = error.driverError as { code?: string; constraint?: string };
    const response = host.switchToHttp().getResponse<Response>();
    if (driver.constraint === 'ck_public_booking_daily_phone') {
      response
        .status(409)
        .json({ message: 'Não foi possível reservar este horário.' });
      return;
    }
    const code =
      driver.code && /^[0-9A-Z]{5}$/.test(driver.code)
        ? driver.code
        : 'unknown';
    this.logger.error(
      'Public booking database operation failed (' + code + ').',
    );
    response
      .status(503)
      .json({ message: 'Agendamento temporariamente indisponível.' });
  }
}

@UseFilters(PublicBookingDatabaseFilter)
@Controller('organizations/:slug/public-booking/:module')
@UseGuards(OrganizationAccessGuard)
@RequireOrganizationRoles('owner', 'admin')
class BookingSettingsController {
  constructor(private readonly booking: PublicBookingService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  settings(@Param('slug') slug: string, @Param('module') module: string) {
    return this.booking.settings(slug, module);
  }

  @Put()
  configure(
    @Param('slug') slug: string,
    @Param('module') module: string,
    @Body() input: PublicBookingSettingsDto,
  ) {
    return this.booking.configure(slug, module, input);
  }
}

@Public()
@UseFilters(PublicBookingDatabaseFilter)
@Controller('public-booking/:slug/:module')
class PublicBookingController {
  constructor(private readonly booking: PublicBookingService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  catalog(@Param('slug') slug: string, @Param('module') module: string) {
    return this.booking.catalog(slug, module);
  }

  @Get('availability')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @Header('Cache-Control', 'no-store')
  availability(
    @Param('slug') slug: string,
    @Param('module') module: string,
    @Query() input: PublicBookingSlotDto,
  ) {
    return this.booking.availability(slug, module, input);
  }

  @Post('combinations')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Header('Cache-Control', 'no-store')
  combinations(
    @Param('slug') slug: string,
    @Param('module') module: string,
    @Body() input: PublicBookingCombinationDto,
  ) {
    return this.booking.combinations(slug, module, input);
  }

  @Post('verification/start')
  @Throttle({ default: { limit: 6, ttl: 60000 } })
  @Header('Cache-Control', 'no-store')
  startVerification(
    @Param('slug') slug: string,
    @Param('module') module: string,
    @Body() input: PublicBookingContactDto,
  ) {
    return this.booking.startVerification(slug, module, input);
  }

  @Post('verification/verify')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Header('Cache-Control', 'no-store')
  verifyContact(
    @Param('slug') slug: string,
    @Param('module') module: string,
    @Body() input: PublicBookingVerifyDto,
  ) {
    return this.booking.verifyContact(slug, module, input);
  }

  @Post('recover')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Header('Cache-Control', 'no-store')
  recover(
    @Param('slug') slug: string,
    @Param('module') module: string,
    @Body() input: PublicBookingRecoveryDto,
  ) {
    return this.booking.recover(slug, module, input);
  }

  @Post('appointments')
  @Throttle({ default: { limit: 12, ttl: 60000 } })
  @Header('Cache-Control', 'no-store')
  book(
    @Param('slug') slug: string,
    @Param('module') module: string,
    @Body() input: PublicBookingCreateDto,
  ) {
    return this.booking.book(slug, module, input);
  }

  @Post('manage')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Header('Cache-Control', 'no-store')
  inspect(
    @Param('slug') slug: string,
    @Param('module') module: string,
    @Body() input: PublicBookingTokenDto,
  ) {
    return this.booking.inspect(slug, module, input.token);
  }

  @Post('cancel')
  @Throttle({ default: { limit: 12, ttl: 60000 } })
  @Header('Cache-Control', 'no-store')
  cancel(
    @Param('slug') slug: string,
    @Param('module') module: string,
    @Body() input: PublicBookingCancelDto,
  ) {
    return this.booking.cancel(slug, module, input.token, input.itemId);
  }

  @Post('reschedule')
  @Throttle({ default: { limit: 12, ttl: 60000 } })
  @Header('Cache-Control', 'no-store')
  reschedule(
    @Param('slug') slug: string,
    @Param('module') module: string,
    @Body() input: PublicBookingRescheduleDto,
  ) {
    return this.booking.reschedule(slug, module, input);
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([Organization, OrganizationMembership])],
  controllers: [BookingSettingsController, PublicBookingController],
  providers: [
    OrganizationAccessGuard,
    PublicBookingService,
    PublicBookingIdentityService,
    SimulatedPublicBookingVerificationProvider,
    {
      provide: PublicBookingVerificationProvider,
      inject: [SimulatedPublicBookingVerificationProvider, BookingDelivery],
      useFactory: (
        simulator: SimulatedPublicBookingVerificationProvider,
        provider: BookingDelivery,
      ) =>
        ['production', 'staging'].includes(process.env.NODE_ENV ?? '')
          ? provider
          : simulator,
    },
    BookingDelivery,
  ],
})
export class PublicBookingModule {
  static register(
    sources: Type<BookingSource>[],
    imports: ModuleMetadata['imports'] = [],
  ): DynamicModule {
    return {
      module: PublicBookingModule,
      imports,
      providers: [
        ...sources,
        {
          provide: BOOKING_SOURCES,
          inject: sources,
          useFactory: (...adapters: BookingSource[]) => adapters,
        },
      ],
    };
  }
}
