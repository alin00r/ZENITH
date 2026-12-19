import { Module } from '@nestjs/common';
import { OrdersController, GuestOrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({ imports: [NotificationsModule], controllers: [OrdersController, GuestOrdersController], providers: [OrdersService], exports: [OrdersService] })
export class OrdersModule {}

