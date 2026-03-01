import { ForbiddenException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, LessThan, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'node:crypto';

import { UsersService, BCRYPT_ROUNDS } from '../users/users.service';
import { User } from '../users/entities/user.entity';
import { RefreshToken } from './entities/refresh-token.entity';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { AuthResponseDto } from './dto/auth-response.dto';
import { JwtPayload } from './strategies/jwt.strategy';
import { durationToSeconds } from '../../common/utils/duration';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly accessTtlSeconds: number;
  private readonly refreshTtlSeconds: number;
  /** Compared against when the email is unknown, so response time does not reveal which emails exist. */
  private readonly dummyHash = bcrypt.hashSync('dummy-password-for-timing', BCRYPT_ROUNDS);

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    configService: ConfigService,
    @InjectRepository(RefreshToken)
    private readonly refreshTokenRepository: Repository<RefreshToken>,
  ) {
    this.accessTtlSeconds = durationToSeconds(configService.get('JWT_ACCESS_EXPIRES_IN', '15m'));
    this.refreshTtlSeconds = durationToSeconds(configService.get('JWT_REFRESH_EXPIRES_IN', '7d'));
  }

  async register(dto: RegisterDto): Promise<AuthResponseDto> {
    const user = await this.usersService.create(dto);
    return this.issueTokens(user);
  }

  async login(dto: LoginDto): Promise<AuthResponseDto> {
    const user = await this.usersService.findByEmailWithPassword(dto.email);
    const passwordOk = await bcrypt.compare(dto.password, user?.passwordHash ?? this.dummyHash);

    if (!user || !user.passwordHash || !passwordOk) {
      throw new UnauthorizedException('Invalid email or password');
    }
    if (!user.isActive) {
      throw new ForbiddenException('Account is disabled');
    }
    return this.issueTokens(user);
  }

  /**
   * Refresh token rotation with reuse detection.
   * Each refresh token is single-use: the row is claimed atomically (used_at IS NULL -> now()),
   * so two concurrent requests with the same token cannot both succeed. Presenting an
   * already-used token means it leaked, so every session of that user is revoked.
   */
  async refreshTokens(rawToken: string): Promise<AuthResponseDto> {
    const tokenHash = this.hashToken(rawToken);
    const stored = await this.refreshTokenRepository.findOne({ where: { tokenHash } });

    if (!stored) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (stored.usedAt) {
      await this.refreshTokenRepository.delete({ userId: stored.userId });
      this.logger.warn(`Refresh token reuse detected for user ${stored.userId}; all sessions revoked`);
      throw new ForbiddenException('Refresh token reuse detected. Please sign in again.');
    }

    if (stored.expiresAt.getTime() <= Date.now()) {
      await this.refreshTokenRepository.delete({ id: stored.id });
      throw new UnauthorizedException('Refresh token has expired');
    }

    const claimed = await this.refreshTokenRepository.update(
      { id: stored.id, usedAt: IsNull() },
      { usedAt: new Date() },
    );
    if (!claimed.affected) {
      // Another request rotated this token between our read and update: treat as reuse.
      await this.refreshTokenRepository.delete({ userId: stored.userId });
      throw new ForbiddenException('Refresh token reuse detected. Please sign in again.');
    }

    const user = await this.usersService.findById(stored.userId).catch(() => null);
    if (!user || !user.isActive) {
      await this.refreshTokenRepository.delete({ userId: stored.userId });
      throw new UnauthorizedException('User account is inactive or not found');
    }

    return this.issueTokens(user);
  }

  /** Signs out one session (when its refresh token is given) or all sessions of the user. */
  async logout(userId: string, rawToken?: string): Promise<{ message: string }> {
    if (rawToken) {
      await this.refreshTokenRepository.delete({ userId, tokenHash: this.hashToken(rawToken) });
    } else {
      await this.refreshTokenRepository.delete({ userId });
    }
    return { message: 'Logged out successfully' };
  }

  async deleteAccount(userId: string): Promise<{ message: string }> {
    await this.refreshTokenRepository.delete({ userId });
    await this.usersService.remove(userId);
    return { message: 'Account deleted successfully' };
  }

  private async issueTokens(user: User): Promise<AuthResponseDto> {
    const payload: JwtPayload = { sub: user.id, email: user.email, role: user.role };
    const accessToken = await this.jwtService.signAsync(payload, { expiresIn: this.accessTtlSeconds });

    const refreshToken = randomBytes(48).toString('base64url');
    await this.refreshTokenRepository.insert({
      userId: user.id,
      tokenHash: this.hashToken(refreshToken),
      expiresAt: new Date(Date.now() + this.refreshTtlSeconds * 1000),
      usedAt: null,
    });

    // Opportunistic cleanup of this user's dead tokens keeps the table small without a cron job.
    // Used tokens are kept until expiry so reuse can still be detected.
    await this.refreshTokenRepository.delete({ userId: user.id, expiresAt: LessThan(new Date()) });

    return {
      accessToken,
      refreshToken,
      expiresIn: this.accessTtlSeconds,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        avatarUrl: user.avatarUrl,
        role: user.role,
        isActive: user.isActive,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },
    };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
