import { Body, Controller, Get, Header, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { AdminResponseDto, LoginResponseDto } from './auth-response.dto';
import { LoginDto } from './auth.dto';
import { AuthService } from './auth.service';
import { AdminRequest, Public, Rate } from './security';

@ApiTags('Admin authentication') @Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}
  @Public() @Rate('login', 5, 300) @Post('login') @HttpCode(200) @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: LoginResponseDto })
  login(@Body() dto: LoginDto) { return this.auth.login(dto); }
  @ApiBearerAuth() @ApiOkResponse({ type: AdminResponseDto }) @Get('me') @Header('Cache-Control', 'no-store') me(@Req() req: AdminRequest): AdminResponseDto { return req.admin; }
  @ApiBearerAuth() @Post('logout') @HttpCode(204) logout(@Req() req: AdminRequest) { return this.auth.logout(req.sessionHash); }
}
