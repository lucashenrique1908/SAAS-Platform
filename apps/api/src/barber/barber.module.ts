import { BarberNotificationWebhookController } from './barber-notification-webhook.controller.js';
import { BarberNotificationEventsService } from './barber-notification-events.service.js';
import { BarberNotificationTemplatesService } from './barber-notification-templates.service.js';
import { BarberNotificationManagementController } from './barber-notification-management.controller.js';
import { BarberNotificationWorker } from './barber-notification-worker.service.js';
import {
  BarberEmailProvider,
  ResendBarberEmailProvider,
} from './barber-email-provider.js';
import { BarberNotificationSettingsController } from './barber-notification-settings.controller.js';
import { BarberNotificationSettingsService } from './barber-notification-settings.service.js';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrganizationAccessGuard } from '../auth/guards/organization-access.guard.js';
import { AuthModule } from '../auth/auth.module.js';
import { Organization } from '../organizations/organization.entity.js';
import { OrganizationMembership } from '../organizations/organization-membership.entity.js';
import { OrganizationModule } from '../organizations/organization-module.entity.js';
import { User } from '../users/user.entity.js';
import { BarberAccessGuard } from './barber-access.guard.js';
import {
  BarberBusinessProfile,
  BarberClient,
  BarberProfessional,
  BarberProfessionalManager,
  BarberProfessionalService,
  BarberService,
  BarberWorkingHours,
  BarberAvailabilityException,
  BarberAppointment,
} from './barber.entities.js';
import { BarberController } from './barber.controller.js';
import { BarberCustomerController } from './barber-customer.controller.js';
import { BarberServiceLayer } from './barber.service.js';
import { BarberBookingExpiryService } from './barber-booking-expiry.service.js';
import { BarberSchedulingService } from './barber-scheduling.service.js';
import { BarberPaymentsController } from './barber-payments.controller.js';
import { BarberPaymentsService } from './barber-payments.service.js';
import {
  BarberPaymentMethod,
  BarberPaymentMovement,
} from './barber-payment.entity.js';

@Module({
  imports: [
    AuthModule,
    TypeOrmModule.forFeature([
      Organization,
      OrganizationMembership,
      OrganizationModule,
      User,
      BarberBusinessProfile,
      BarberProfessional,
      BarberProfessionalManager,
      BarberService,
      BarberProfessionalService,
      BarberClient,
      BarberWorkingHours,
      BarberAvailabilityException,
      BarberAppointment,
      BarberPaymentMethod,
      BarberPaymentMovement,
    ]),
  ],
  exports: [BarberSchedulingService, BarberNotificationEventsService],
  controllers: [
    BarberController,
    BarberPaymentsController,
    BarberCustomerController,
    BarberNotificationSettingsController,
    BarberNotificationManagementController,
    BarberNotificationWebhookController,
  ],
  providers: [
    OrganizationAccessGuard,
    BarberAccessGuard,
    BarberServiceLayer,
    BarberSchedulingService,
    BarberBookingExpiryService,
    BarberPaymentsService,
    BarberNotificationSettingsService,
    BarberNotificationEventsService,
    BarberNotificationTemplatesService,
    BarberNotificationWorker,
    { provide: BarberEmailProvider, useClass: ResendBarberEmailProvider },
  ],
})
export class BarberModule {}
