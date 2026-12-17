import { Body, Controller, Get, Header, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PUBLIC_CACHE, Public } from '../auth/security';
import { AnnouncementDto } from './announcements.dto';
import { AnnouncementsService } from './announcements.service';

@ApiTags('Announcements')
@Controller()
export class AnnouncementsController {
  constructor(private readonly announcements: AnnouncementsService) {}

  @Public()
  @Header('Cache-Control', PUBLIC_CACHE)
  @Get('announcement')
  get() {
    return this.announcements.get();
  }

  @ApiBearerAuth()
  @Get('admin/announcement')
  getForAdmin() {
    return this.announcements.get();
  }

  @ApiBearerAuth()
  @Put('admin/announcement')
  save(@Body() dto: AnnouncementDto) {
    return this.announcements.save(dto);
  }
}
