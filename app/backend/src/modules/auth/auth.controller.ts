import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { LogoutDto } from './dto/logout.dto';
import { AuthResponseDto } from './dto/auth-response.dto';
import { Public } from '../../common/decorators/public.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ApiEnvelopeResponse } from '../../common/decorators/api-envelope.decorator';
import { MessageResponseDto } from '../../common/dto/message-response.dto';
import { UserResponseDto } from '../users/dto/user-response.dto';
import { User } from '../users/entities/user.entity';

// Credential endpoints get a much tighter limit than the global default (per IP).
const AUTH_THROTTLE = { default: { limit: 10, ttl: 60_000 } };

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Throttle(AUTH_THROTTLE)
  @Post('register')
  @ApiOperation({ summary: 'Register a new account' })
  @ApiEnvelopeResponse(AuthResponseDto, HttpStatus.CREATED)
  register(@Body() dto: RegisterDto): Promise<AuthResponseDto> {
    return this.authService.register(dto);
  }

  @Public()
  @Throttle(AUTH_THROTTLE)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Login with email and password' })
  @ApiEnvelopeResponse(AuthResponseDto)
  login(@Body() dto: LoginDto): Promise<AuthResponseDto> {
    return this.authService.login(dto);
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate the refresh token and get a new access token' })
  @ApiEnvelopeResponse(AuthResponseDto)
  refresh(@Body() dto: RefreshTokenDto): Promise<AuthResponseDto> {
    return this.authService.refreshTokens(dto.refreshToken);
  }

  @ApiBearerAuth()
  @Get('me')
  @ApiOperation({ summary: 'Get the authenticated user' })
  @ApiEnvelopeResponse(UserResponseDto)
  getMe(@CurrentUser() user: User): User {
    return user;
  }

  @ApiBearerAuth()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign out this session (with refreshToken) or all sessions (without)' })
  @ApiEnvelopeResponse(MessageResponseDto)
  logout(@CurrentUser('id') userId: string, @Body() dto: LogoutDto): Promise<MessageResponseDto> {
    return this.authService.logout(userId, dto.refreshToken);
  }

  @ApiBearerAuth()
  @Delete('account')
  @ApiOperation({ summary: 'Delete the current account' })
  @ApiEnvelopeResponse(MessageResponseDto)
  deleteAccount(@CurrentUser('id') userId: string): Promise<MessageResponseDto> {
    return this.authService.deleteAccount(userId);
  }
}
