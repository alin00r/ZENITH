import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AdminRequest, PUBLIC_CACHE, Public } from '../auth/security';
import { OrdersService } from '../orders/orders.service';
import { MoneyRecordDto, ReviewDto } from './payments.dto';
import { PaymentsService } from './payments.service';
@ApiTags('Payments') @Controller()
export class PaymentsController {
  constructor(private readonly payments: PaymentsService, private readonly orders: OrdersService) {}
  @Public() @Header('Cache-Control', PUBLIC_CACHE) @Get('payments/methods') methods() { return { methods: this.orders.paymentMethods(), currency: 'EGP', minor_unit: 'piastre' }; }
  @ApiBearerAuth() @Post('admin/orders/:id/payments/:submission/review')
  review(@Param('id', ParseUUIDPipe) id: string, @Param('submission', ParseUUIDPipe) submission: string, @Body() dto: ReviewDto, @Req() req: AdminRequest) { return this.payments.review(id, submission, dto, req.admin.id); }
  @ApiBearerAuth() @Post('admin/orders/:id/refund') refund(@Param('id', ParseUUIDPipe) id: string, @Body() dto: MoneyRecordDto, @Req() req: AdminRequest) { return this.payments.money(id, 'REFUND', dto, req.admin.id); }
  @ApiBearerAuth() @Post('admin/orders/:id/collection') collection(@Param('id', ParseUUIDPipe) id: string, @Body() dto: MoneyRecordDto, @Req() req: AdminRequest) { return this.payments.money(id, 'COLLECTION', dto, req.admin.id); }
  @ApiBearerAuth() @Post('admin/orders/:id/remittance') remittance(@Param('id', ParseUUIDPipe) id: string, @Body() dto: MoneyRecordDto, @Req() req: AdminRequest) { return this.payments.money(id, 'REMITTANCE', dto, req.admin.id); }
}
