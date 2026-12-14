import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { hash, passwordHash, passwordMatches, token } from '../common/crypto';
import { LoginDto } from './auth.dto';
import { LoginResponseDto } from './auth-response.dto';

@Injectable()
export class AuthService {
  private readonly dummy = passwordHash(token());
  constructor(private readonly db: DataSource, private readonly config: ConfigService) {}
  async login(dto: LoginDto): Promise<LoginResponseDto> {
    const rows = await this.db.query('SELECT id,email,password_hash,active FROM admins WHERE email=$1', [dto.email]) as { id: string; email: string; password_hash: string; active: boolean }[];
    const admin = rows[0];
    const valid = await passwordMatches(dto.password, admin?.password_hash ?? await this.dummy);
    if (!valid || !admin?.active) throw new UnauthorizedException('Invalid email or password');
    const accessToken = token();
    const expiresAt = new Date(Date.now() + this.config.getOrThrow<number>('SESSION_HOURS') * 3600000);
    await this.db.query('INSERT INTO admin_sessions(token_hash,admin_id,expires_at) VALUES($1,$2,$3)', [hash(accessToken), admin.id, expiresAt]);
    return { accessToken, expiresAt, admin: { id: admin.id, email: admin.email } };
  }
  async logout(sessionHash: string): Promise<void> {
    await this.db.query('DELETE FROM admin_sessions WHERE token_hash=$1', [sessionHash]);
  }
}
