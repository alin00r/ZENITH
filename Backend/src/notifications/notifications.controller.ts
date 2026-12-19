import { Body, Controller, Get, HttpCode, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Rate } from '../auth/security';
import { NotificationSettingsDto } from './notifications.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('Order emails') @ApiBearerAuth() @Controller('admin/notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get() get() { return this.notifications.get(); }

  @Put() save(@Body() dto: NotificationSettingsDto) { return this.notifications.save(dto); }

  @Rate('notification-test', 5, 300) @HttpCode(200) @Post('test')
  test() { return this.notifications.sendTest(); }
}
