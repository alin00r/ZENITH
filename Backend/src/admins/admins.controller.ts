import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AdminsService } from './admins.service';
@ApiTags('Admins') @ApiBearerAuth() @Controller('admin/admins')
export class AdminsController {
  constructor(private readonly admins: AdminsService) {}
  @Get() list() { return this.admins.list(); }
}
