import { ConflictException, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { Repository } from 'typeorm';

import { UsersService, BCRYPT_ROUNDS } from './users.service';
import { User } from './entities/user.entity';

jest.mock('bcrypt', () => ({ hash: jest.fn(async () => 'hashed') }));

describe('UsersService', () => {
  let service: UsersService;
  let repo: Record<'exists' | 'create' | 'save' | 'findOne' | 'softRemove', jest.Mock>;

  beforeEach(() => {
    jest.clearAllMocks();
    repo = {
      exists: jest.fn().mockResolvedValue(false),
      create: jest.fn((input: Partial<User>) => input),
      save: jest.fn(async (u: Partial<User>) => ({ id: 'user-1', ...u })),
      findOne: jest.fn(),
      softRemove: jest.fn(),
    };
    service = new UsersService(repo as unknown as Repository<User>);
  });

  describe('create', () => {
    it('normalizes the email, hashes the password and defaults the role', async () => {
      const created = await service.create({ email: '  Jane@Example.COM ', password: 'secret123' });

      expect(repo.exists).toHaveBeenCalledWith({ where: { email: 'jane@example.com' } });
      expect(bcrypt.hash).toHaveBeenCalledWith('secret123', BCRYPT_ROUNDS);
      expect(created).toMatchObject({ email: 'jane@example.com', passwordHash: 'hashed', role: 'user' });
    });

    it('rejects an email that is already registered', async () => {
      repo.exists.mockResolvedValue(true);
      await expect(service.create({ email: 'a@b.co', password: 'x' })).rejects.toBeInstanceOf(ConflictException);
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('maps a unique-violation race (23505) to a conflict', async () => {
      repo.save.mockRejectedValue(Object.assign(new Error('duplicate'), { code: '23505' }));
      await expect(service.create({ email: 'a@b.co', password: 'x' })).rejects.toBeInstanceOf(ConflictException);
    });

    it('rethrows unexpected database errors', async () => {
      repo.save.mockRejectedValue(new Error('connection lost'));
      await expect(service.create({ email: 'a@b.co', password: 'x' })).rejects.toThrow('connection lost');
    });
  });

  it('findById throws NotFound for a missing user', async () => {
    repo.findOne.mockResolvedValue(null);
    await expect(service.findById('missing')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('remove soft-deletes the user', async () => {
    const user = { id: 'user-1' } as User;
    repo.findOne.mockResolvedValue(user);
    await service.remove('user-1');
    expect(repo.softRemove).toHaveBeenCalledWith(user);
  });
});
