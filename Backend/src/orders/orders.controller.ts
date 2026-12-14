import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiHeader, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { AdminRequest, Public, Rate } from '../auth/security';
import { CheckoutDto, OrderListDto, PhoneOrdersDto, TrackOrderDto, TransitionDto } from './orders.dto';
import { OrdersService } from './orders.service';
import { CheckoutResponseDto, GuestOrderResponseDto } from './order-response.dto';

@ApiTags('Guest orders') @Controller('orders')
export class GuestOrdersController {
  constructor(private readonly orders: OrdersService) {}
  @Public() @Rate('checkout', 10, 300) @Post()
  @ApiHeader({ name: 'Idempotency-Key', required: true }) @ApiHeader({ name: 'X-Checkout-Secret', required: true })
  @ApiCreatedResponse({ type: CheckoutResponseDto })
  checkout(@Body() dto: CheckoutDto, @Headers('idempotency-key') key?: string, @Headers('x-checkout-secret') replay?: string) { return this.orders.checkout(dto, key, replay); }
  @Public() @Rate('phone-orders', 15, 300) @Post('by-phone')
  byPhone(@Body() dto: PhoneOrdersDto) { return this.orders.byPhone(dto); }
  @Public() @Rate('order-lookup', 5, 300) @Post('track')
  @ApiOkResponse({ type: CheckoutResponseDto })
  track(@Body() dto: TrackOrderDto) { return this.orders.track(dto); }
  @Public() @Rate('guest', 60) @Get(':reference') @ApiHeader({ name: 'X-Guest-Token', required: true })
  @ApiOkResponse({ type: GuestOrderResponseDto })
  get(@Param('reference') reference: string, @Headers('x-guest-token') access?: string) { return this.orders.guest(reference, access); }
}
@ApiTags('Admin orders') @ApiBearerAuth() @Controller('admin/orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}
  @Get() list(@Query() dto: OrderListDto) { return this.orders.list(dto); }
  @Get(':id') details(@Param('id', ParseUUIDPipe) id: string) { return this.orders.details(this.orders.db.manager, id, true); }
  @Patch(':id/status') transition(@Param('id', ParseUUIDPipe) id: string, @Body() dto: TransitionDto, @Req() req: AdminRequest) { return this.orders.transition(id, dto, req.admin.id); }
}
