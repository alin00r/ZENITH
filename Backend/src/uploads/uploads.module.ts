import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { OrdersModule } from '../orders/orders.module';
import { PaymentsModule } from '../payments/payments.module';
import { ImageKitStorage } from './imagekit-storage';
import { UploadsController } from './uploads.controller';
import { UploadsService } from './uploads.service';

@Module({
  imports: [
    OrdersModule,
    PaymentsModule,
    // Memory storage: files are validated and re-encoded before anything is written. Exactly one file, no text fields.
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({ limits: { fileSize: config.getOrThrow<number>('UPLOAD_MAX_BYTES'), files: 1, fields: 0, parts: 1 } }),
    }),
  ],
  controllers: [UploadsController],
  providers: [UploadsService, ImageKitStorage],
  exports: [UploadsService, ImageKitStorage],
})
export class UploadsModule {}
