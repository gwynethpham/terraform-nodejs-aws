import { UserRole } from '../entities/user.entity';

/** Internal input for UsersService.create (not exposed over HTTP; registration uses RegisterDto). */
export interface CreateUserInput {
  email: string;
  password: string;
  displayName?: string;
  role?: UserRole;
}
