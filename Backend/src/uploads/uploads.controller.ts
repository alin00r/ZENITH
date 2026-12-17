import { BadRequestException, Controller, Get, Headers, Param, ParseUUIDPipe, Post, Req, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiHeader, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { createReadStream } from 'node:fs';
import { Public, Rate } from '../auth/security';
import { OrdersService } from '../orders/orders.service';
import { PaymentsService } from '../payments/payments.service';
import { REVIEW_VIDEO_MAX_BYTES } from './review-video';
import { UploadsService } from './uploads.service';

interface UploadedMedia { buffer: Buffer; mimetype: string; size: number }
const FILE_BODY = { schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } };
const required = (file: UploadedMedia | undefined): Buffer => {
  if (!file?.buffer?.length) throw new BadRequestException('Exactly one multipart file field named "file" is required');
  return file.buffer;
};
const sendPrivate = (res: Response, data: Buffer, mime: string): void => {
  res.setHeader('Content-Type', mime);
  res.setHeader('Content-Length', String(data.length));
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Disposition', 'inline');
  res.end(data);
};

@ApiTags('Uploads') @Controller()
export class UploadsController {
  constructor(private readonly uploads: UploadsService, private readonly orders: OrdersService, private readonly payments: PaymentsService) {}

  @ApiBearerAuth() @Rate('admin-upload', 20) @Post('admin/uploads')
  @UseInterceptors(FileInterceptor('file')) @ApiConsumes('multipart/form-data') @ApiBody(FILE_BODY)
  adminUpload(@UploadedFile() file?: UploadedMedia) { return this.uploads.createPublicImage(required(file)); }

  @ApiBearerAuth() @Rate('review-media', 20) @Post('admin/reviews/media')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: REVIEW_VIDEO_MAX_BYTES, files: 1, fields: 0, parts: 1 } }))
  @ApiConsumes('multipart/form-data') @ApiBody(FILE_BODY)
  reviewMedia(@UploadedFile() file?: UploadedMedia) { return this.uploads.createReviewMedia(required(file), file?.mimetype); }

  /** Public images and review videos; local files support single byte ranges, cloud files redirect to the CDN. */
  @Public() @Get('uploads/public/:id')
  async publicMedia(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    const media = await this.uploads.publicMedia(id);
    if (media.type === 'remote') { res.setHeader('Cache-Control', 'public, max-age=3600'); res.redirect(302, media.url); return; }
    const { size, path, mime } = media;
    res.setHeader('Content-Type', mime);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    let start = 0, end = size - 1;
    const range = req.headers.range?.match(/^bytes=(\d*)-(\d*)$/);
    if (range && (range[1] || range[2])) {
      if (range[1]) { start = Number(range[1]); end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1; }
      else { start = Math.max(0, size - Number(range[2])); }
      if (!Number.isSafeInteger(start) || start >= size || start > end) {
        res.status(416).setHeader('Content-Range', `bytes */${size}`);
        res.end();
        return;
      }
      res.status(206).setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
    }
    res.setHeader('Content-Length', String(end - start + 1));
    if (req.method === 'HEAD') { res.end(); return; }
    const stream = createReadStream(path, { start, end });
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  }

  @Public() @Rate('receipt-upload', 5) @Post('orders/:reference/receipts')
  @ApiHeader({ name: 'X-Guest-Token', required: true })
  @UseInterceptors(FileInterceptor('file')) @ApiConsumes('multipart/form-data') @ApiBody(FILE_BODY)
  async guestReceipt(@Param('reference') reference: string, @Headers('x-guest-token') access: string | undefined, @UploadedFile() file?: UploadedMedia) {
    const orderId = await this.orders.authorizeGuest(reference, access);
    return this.uploads.save(required(file), image => this.payments.attachReceipt(orderId, image), 'RECEIPT');
  }

  @Public() @Rate('receipt-view', 60) @Get('orders/:reference/receipts/:id')
  @ApiHeader({ name: 'X-Guest-Token', required: true })
  async guestReceiptImage(@Param('reference') reference: string, @Param('id', ParseUUIDPipe) id: string, @Headers('x-guest-token') access: string | undefined, @Res() res: Response): Promise<void> {
    const orderId = await this.orders.authorizeGuest(reference, access);
    const { data, mime } = await this.uploads.receipt(orderId, id);
    sendPrivate(res, data, mime);
  }

  @ApiBearerAuth() @Rate('admin-receipt', 10) @Post('admin/orders/:id/receipts')
  @UseInterceptors(FileInterceptor('file')) @ApiConsumes('multipart/form-data') @ApiBody(FILE_BODY)
  adminReceipt(@Param('id', ParseUUIDPipe) id: string, @UploadedFile() file?: UploadedMedia) {
    return this.uploads.save(required(file), image => this.payments.attachReceipt(id, image), 'RECEIPT');
  }

  @ApiBearerAuth() @Get('admin/orders/:orderId/receipts/:id')
  async adminReceiptImage(@Param('orderId', ParseUUIDPipe) orderId: string, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response): Promise<void> {
    const { data, mime } = await this.uploads.receipt(orderId, id);
    sendPrivate(res, data, mime);
  }
}
