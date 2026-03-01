import type { components } from './openapi.generated';

/** Friendly aliases over the generated OpenAPI schemas. Regenerate with ./sync-types. */
type Schemas = components['schemas'];

export type User = Schemas['UserResponseDto'];
export type AuthResponse = Schemas['AuthResponseDto'];
export type RegisterRequest = Schemas['RegisterDto'];
export type LoginRequest = Schemas['LoginDto'];
export type UpdateProfileRequest = Schemas['UpdateUserDto'];

/** Every successful response is wrapped by the backend's TransformInterceptor. */
export interface ApiEnvelope<T> {
  success: true;
  data: T;
  timestamp: string;
}

/** Shape of every error response (AllExceptionsFilter). */
export interface ApiError {
  success: false;
  statusCode: number;
  message: string;
  path: string;
  timestamp: string;
}
