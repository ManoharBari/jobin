import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../src/auth/auth.service';

describe('AuthService (Supabase Auth)', () => {
  let prismaMock: any;
  let supabaseAuthMock: any;
  let supabaseAdminAuthMock: any;
  let supabaseServiceMock: any;
  let authService: AuthService;

  beforeEach(() => {
    prismaMock = {
      user: {
        upsert: vi.fn(),
      },
    };

    supabaseAuthMock = {
      signUp: vi.fn(),
      signInWithPassword: vi.fn(),
      refreshSession: vi.fn(),
      getUser: vi.fn(),
    };

    supabaseAdminAuthMock = {
      signOut: vi.fn(),
    };

    supabaseServiceMock = {
      getAnonClient: () => ({ auth: supabaseAuthMock }),
      getAdminClient: () => ({ auth: { admin: supabaseAdminAuthMock } }),
    };

    authService = new AuthService(prismaMock, supabaseServiceMock);
  });

  it('signs up a new user via Supabase Auth and upserts profile', async () => {
    supabaseAuthMock.signUp.mockResolvedValue({
      data: {
        user: { id: '11111111-1111-1111-1111-111111111111', email: 'alice@example.com' },
        session: { access_token: 'sb-access', refresh_token: 'sb-refresh' },
      },
      error: null,
    });
    prismaMock.user.upsert.mockResolvedValue({
      id: '11111111-1111-1111-1111-111111111111',
      email: 'alice@example.com',
      role: 'user',
    });

    const result = await authService.signup({
      email: 'alice@example.com',
      password: 'StrongPassword123!',
    });

    expect(result.user.email).toBe('alice@example.com');
    expect(result.accessToken).toBe('sb-access');
    expect(result.refreshToken).toBe('sb-refresh');
  });

  it('rejects duplicate email signup', async () => {
    supabaseAuthMock.signUp.mockResolvedValue({
      data: { user: null, session: null },
      error: { message: 'User already registered' },
    });

    await expect(
      authService.signup({ email: 'alice@example.com', password: 'StrongPassword123!' }),
    ).rejects.toThrow(ConflictException);
  });

  it('logs in with valid credentials and rejects invalid credentials', async () => {
    supabaseAuthMock.signInWithPassword.mockResolvedValue({
      data: {
        user: { id: '11111111-1111-1111-1111-111111111111', email: 'alice@example.com' },
        session: { access_token: 'sb-access', refresh_token: 'sb-refresh' },
      },
      error: null,
    });
    prismaMock.user.upsert.mockResolvedValue({
      id: '11111111-1111-1111-1111-111111111111',
      email: 'alice@example.com',
      role: 'user',
    });

    const ok = await authService.login({
      email: 'alice@example.com',
      password: 'CorrectPass123!',
    });
    expect(ok.accessToken).toBe('sb-access');

    supabaseAuthMock.signInWithPassword.mockResolvedValue({
      data: { user: null, session: null },
      error: { message: 'Invalid login credentials' },
    });

    await expect(
      authService.login({ email: 'alice@example.com', password: 'WrongPassword!' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('verifies Supabase access token and returns user with role', async () => {
    supabaseAuthMock.getUser.mockResolvedValue({
      data: { user: { id: '11111111-1111-1111-1111-111111111111', email: 'admin@example.com' } },
      error: null,
    });
    prismaMock.user.upsert.mockResolvedValue({
      id: '11111111-1111-1111-1111-111111111111',
      email: 'admin@example.com',
      role: 'admin',
    });

    const user = await authService.verifyAccessToken('sb-access');
    expect(user.role).toBe('admin');
  });
});
