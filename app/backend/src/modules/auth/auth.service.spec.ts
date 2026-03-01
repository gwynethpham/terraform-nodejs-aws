import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash } from 'node:crypto';
import { Repository } from 'typeorm';

import { AuthService } from './auth.service';
import { RefreshToken } from './entities/refresh-token.entity';
import { UsersService } from '../users/users.service';
import { User } from '../users/entities/user.entity';

jest.mock('bcrypt', () => ({
  hashSync: jest.fn(() => 'dummy-hash'),
  compare: jest.fn(),
}));

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

const user: User = {
  id: 'user-1',
  email: 'jane@example.com',
  passwordHash: 'stored-hash',
  displayName: 'Jane',
  avatarUrl: null,
  role: 'user',
  isActive: true,
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-01'),
  deletedAt: null,
};

describe('AuthService', () => {
  let service: AuthService;
  let usersService: jest.Mocked<Pick<UsersService, 'create' | 'findByEmailWithPassword' | 'findById' | 'remove'>>;
  let jwtService: jest.Mocked<Pick<JwtService, 'signAsync'>>;
  let repo: jest.Mocked<Pick<Repository<RefreshToken>, 'findOne' | 'insert' | 'update' | 'delete'>>;
  const compare = bcrypt.compare as jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    usersService = {
      create: jest.fn().mockResolvedValue(user),
      findByEmailWithPassword: jest.fn().mockResolvedValue(user),
      findById: jest.fn().mockResolvedValue(user),
      remove: jest.fn().mockResolvedValue(undefined),
    };
    jwtService = { signAsync: jest.fn().mockResolvedValue('access-token') };
    repo = {
      findOne: jest.fn(),
      insert: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      delete: jest.fn().mockResolvedValue({}),
    };
    const config = { get: (_key: string, fallback: string) => fallback } as unknown as ConfigService;

    service = new AuthService(
      usersService as unknown as UsersService,
      jwtService as unknown as JwtService,
      config,
      repo as unknown as Repository<RefreshToken>,
    );
  });

  describe('login', () => {
    it('issues an access token and a hashed refresh token on valid credentials', async () => {
      compare.mockResolvedValue(true);

      const result = await service.login({ email: user.email, password: 'secret' });

      expect(result.accessToken).toBe('access-token');
      expect(result.expiresIn).toBe(900);
      expect(result.user).not.toHaveProperty('passwordHash');
      expect(jwtService.signAsync).toHaveBeenCalledWith(
        { sub: user.id, email: user.email, role: user.role },
        { expiresIn: 900 },
      );
      const inserted = repo.insert.mock.calls[0][0] as Partial<RefreshToken>;
      expect(inserted.tokenHash).toBe(sha256(result.refreshToken));
      expect(inserted.tokenHash).not.toBe(result.refreshToken);
    });

    it('rejects a wrong password', async () => {
      compare.mockResolvedValue(false);
      await expect(service.login({ email: user.email, password: 'bad' })).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('still runs bcrypt against a dummy hash for unknown emails (timing safety)', async () => {
      usersService.findByEmailWithPassword.mockResolvedValue(null);
      compare.mockResolvedValue(false);

      await expect(service.login({ email: 'nobody@example.com', password: 'x' })).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(compare).toHaveBeenCalledWith('x', 'dummy-hash');
    });

    it('forbids disabled accounts', async () => {
      usersService.findByEmailWithPassword.mockResolvedValue({ ...user, isActive: false });
      compare.mockResolvedValue(true);
      await expect(service.login({ email: user.email, password: 'secret' })).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });
  });

  describe('refreshTokens', () => {
    const stored = (overrides: Partial<RefreshToken> = {}): RefreshToken =>
      ({
        id: 'rt-1',
        userId: user.id,
        tokenHash: sha256('raw'),
        expiresAt: new Date(Date.now() + 60_000),
        usedAt: null,
        ...overrides,
      }) as RefreshToken;

    it('rotates a valid token: claims it once and issues a new pair', async () => {
      repo.findOne.mockResolvedValue(stored());

      const result = await service.refreshTokens('raw');

      expect(repo.findOne).toHaveBeenCalledWith({ where: { tokenHash: sha256('raw') } });
      expect(repo.update).toHaveBeenCalledTimes(1);
      expect(result.refreshToken).not.toBe('raw');
    });

    it('rejects an unknown token', async () => {
      repo.findOne.mockResolvedValue(null);
      await expect(service.refreshTokens('raw')).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('revokes every session when an already-used token is replayed', async () => {
      repo.findOne.mockResolvedValue(stored({ usedAt: new Date() }));

      await expect(service.refreshTokens('raw')).rejects.toBeInstanceOf(ForbiddenException);
      expect(repo.delete).toHaveBeenCalledWith({ userId: user.id });
      expect(repo.insert).not.toHaveBeenCalled();
    });

    it('treats losing the atomic claim race as reuse', async () => {
      repo.findOne.mockResolvedValue(stored());
      repo.update.mockResolvedValue({ affected: 0, raw: [], generatedMaps: [] });

      await expect(service.refreshTokens('raw')).rejects.toBeInstanceOf(ForbiddenException);
      expect(repo.delete).toHaveBeenCalledWith({ userId: user.id });
    });

    it('rejects and deletes an expired token', async () => {
      repo.findOne.mockResolvedValue(stored({ expiresAt: new Date(Date.now() - 1) }));

      await expect(service.refreshTokens('raw')).rejects.toBeInstanceOf(UnauthorizedException);
      expect(repo.delete).toHaveBeenCalledWith({ id: 'rt-1' });
    });

    it('rejects when the user has been deactivated', async () => {
      repo.findOne.mockResolvedValue(stored());
      usersService.findById.mockResolvedValue({ ...user, isActive: false });

      await expect(service.refreshTokens('raw')).rejects.toBeInstanceOf(UnauthorizedException);
      expect(repo.delete).toHaveBeenCalledWith({ userId: user.id });
    });
  });

  describe('logout', () => {
    it('deletes only the given session when a refresh token is provided', async () => {
      await service.logout(user.id, 'raw');
      expect(repo.delete).toHaveBeenCalledWith({ userId: user.id, tokenHash: sha256('raw') });
    });

    it('deletes every session when no refresh token is provided', async () => {
      await service.logout(user.id);
      expect(repo.delete).toHaveBeenCalledWith({ userId: user.id });
    });
  });
});
