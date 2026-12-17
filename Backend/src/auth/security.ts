import { CanActivate, ExecutionContext, Injectable, SetMetadata, UnauthorizedException, HttpException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { Request } from 'express';
import { hash } from '../common/crypto';

export const Public = () => SetMetadata('public', true);
/** Shared CDN caching for anonymous storefront reads: edge-cached 60 s, served stale up to 5 min while refreshing; never cached by browsers. */
export const PUBLIC_CACHE = 'public, max-age=0, s-maxage=60, stale-while-revalidate=300';
export const Rate = (name: string, limit: number, seconds = 60) => SetMetadata('rate', { name, limit, seconds });
export interface AdminRequest extends Request { admin: { id: string; email: string }; sessionHash: string }

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(private readonly db: DataSource, private readonly reflector: Reflector) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AdminRequest>();
    const rate = this.reflector.getAllAndOverride<{ name: string; limit: number; seconds: number }>('rate', [context.getHandler(), context.getClass()]);
    if (rate) {
      const rows = await this.db.query(`INSERT INTO rate_limits(key,hits,expires_at)
        VALUES($1,1,now()+$2*interval '1 second') ON CONFLICT(key) DO UPDATE SET
        hits=CASE WHEN rate_limits.expires_at <= now() THEN 1 ELSE rate_limits.hits+1 END,
        expires_at=CASE WHEN rate_limits.expires_at <= now() THEN now()+$2*interval '1 second' ELSE rate_limits.expires_at END
        RETURNING hits`, [hash(`${rate.name}:${req.ip}`), rate.seconds]) as { hits: number }[];
      if (rows[0].hits > rate.limit) throw new HttpException('Too many requests', 429);
    }
    if (this.reflector.getAllAndOverride<boolean>('public', [context.getHandler(), context.getClass()])) return true;
    const bearer = req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/);
    if (!bearer) throw new UnauthorizedException('Authentication required');
    const sessionHash = hash(bearer[1]);
    const rows = await this.db.query(`SELECT a.id,a.email FROM admin_sessions s JOIN admins a ON a.id=s.admin_id
      WHERE s.token_hash=$1 AND s.expires_at>now() AND a.active`, [sessionHash]) as { id: string; email: string }[];
    if (!rows[0]) throw new UnauthorizedException('Authentication required');
    req.admin = rows[0]; req.sessionHash = sessionHash;
    return true;
  }
}
