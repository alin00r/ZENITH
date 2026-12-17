import { Body, Controller, Get, Header, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PUBLIC_CACHE, Public } from '../auth/security';
import { ShippingDto } from './shipping.dto';
import { ShippingService } from './shipping.service';
@ApiTags('Shipping') @Controller()
export class ShippingController {
  constructor(private readonly shipping: ShippingService) {}
  @Public() @Header('Cache-Control', PUBLIC_CACHE) @Get('shipping') list() { return this.shipping.list(); }
  @ApiBearerAuth() @Get('admin/shipping') adminList() { return this.shipping.list(true); }
  @ApiBearerAuth() @Put('admin/shipping') save(@Body() dto: ShippingDto) { return this.shipping.save(dto); }
}
