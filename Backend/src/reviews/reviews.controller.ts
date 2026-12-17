import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PUBLIC_CACHE, Public, Rate } from '../auth/security';
import { ReviewsService } from './reviews.service';
import { CustomerReviewDto, SubmitReviewDto } from './reviews.dto';

@ApiTags('Customer reviews') @Controller()
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}
  @Public() @Header('Cache-Control', PUBLIC_CACHE) @Get('reviews') list() { return this.reviews.list(); }
  @Public() @Rate('submit-review', 3, 3600) @Post('reviews')
  submit(@Body() dto: SubmitReviewDto) { return this.reviews.submit(dto); }
  @ApiBearerAuth() @Get('admin/reviews') admin() { return this.reviews.list(true); }
  @ApiBearerAuth() @Post('admin/reviews') create(@Body() dto: CustomerReviewDto) { return this.reviews.save(dto); }
  @ApiBearerAuth() @Put('admin/reviews/:id') update(@Param('id',ParseUUIDPipe) id: string,@Body() dto: CustomerReviewDto) { return this.reviews.save(dto,id); }
  @ApiBearerAuth() @Delete('admin/reviews/:id') @HttpCode(204) remove(@Param('id',ParseUUIDPipe) id: string) { return this.reviews.remove(id); }
}
