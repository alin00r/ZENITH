import { Module } from '@nestjs/common';
import { OrdersController, GuestOrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

@Module({ controllers: [OrdersController, GuestOrdersController], providers: [OrdersService], exports: [OrdersService] })
export class OrdersModule {}

