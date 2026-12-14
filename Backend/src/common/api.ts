import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Injectable, Logger } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { Request, Response } from 'express';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class PageDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10000) page = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
}

@Catch()
@Injectable()
export class ApiErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('API');
  catch(error: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();
    let status = 500;
    let message: unknown = 'Internal server error';
    if (error instanceof HttpException) {
      status = error.getStatus();
      const body = error.getResponse();
      message = typeof body === 'string' ? body : (body as { message?: unknown }).message;
    } else if (error instanceof QueryFailedError) {
      const code = (error.driverError as { code?: string }).code;
      if (['23505', '23503', '23514', '40001', '40P01'].includes(code ?? '')) {
        status = 409;
        message = 'Conflicting data or concurrent change; check the request and retry';
      }
      if (code === '23505' && (error.driverError as { constraint?: string }).constraint === 'products_slug_key') {
        message = 'Product slug already exists';
      }
      if (['23502','22001','22003','22P02'].includes(code ?? '')) { status = 400; message = 'Invalid field value'; }
    }
    // Never log SQL parameters, request bodies, headers, URLs, or exception messages.
    if (status === 500) this.logger.error(JSON.stringify({ requestId: res.getHeader('X-Request-ID'), method: req.method, status, errorType: error instanceof Error ? error.name : 'Unknown', databaseCode: error instanceof QueryFailedError ? (error.driverError as { code?: string }).code : undefined }));
    res.status(status).json({ statusCode: status, message, requestId: res.getHeader('X-Request-ID') });
  }
}
