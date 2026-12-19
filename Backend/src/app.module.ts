import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { AccessGuard } from './auth/security';
import { ApiErrorFilter } from './common/api';
import { CleanupService } from './cleanup.service';
import { CronController } from './cron.controller';
import { validateEnvironment } from './config/environment';
import { databaseOptions } from './database/database-options';
import { AuthModule } from './auth/auth.module';
import { AdminsModule } from './admins/admins.module';
import { ProductsModule } from './products/products.module';
import { OrdersModule } from './orders/orders.module';
import { PaymentsModule } from './payments/payments.module';
import { ShippingModule } from './shipping/shipping.module';
import { UploadsModule } from './uploads/uploads.module';
import { HealthModule } from './health/health.module';
import { ReviewsModule } from './reviews/reviews.module';
import { AnnouncementsModule } from './announcements/announcements.module';
import { NotificationsModule } from './notifications/notifications.module';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnvironment,
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => databaseOptions({
        DB_HOST: config.getOrThrow<string>('DB_HOST'),
        DB_PORT: config.getOrThrow<number>('DB_PORT'),
        DB_USERNAME: config.getOrThrow<string>('DB_USERNAME'),
        DB_PASSWORD: config.getOrThrow<string>('DB_PASSWORD'),
        DB_DATABASE: config.getOrThrow<string>('DB_DATABASE'),
        DB_SSL: config.getOrThrow<boolean>('DB_SSL'),
      }),
    }),
    AuthModule,
    AdminsModule,
    ProductsModule,
    OrdersModule,
    PaymentsModule,
    ShippingModule,
    UploadsModule,
    HealthModule,
    ReviewsModule,
    AnnouncementsModule,
    NotificationsModule,
  ],
  controllers: [CronController],
  providers: [CleanupService, { provide: APP_GUARD, useClass: AccessGuard }, { provide: APP_FILTER, useClass: ApiErrorFilter }],
})
export class AppModule {}
