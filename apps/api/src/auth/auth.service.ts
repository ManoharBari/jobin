import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { LoginDto, SignupDto } from '@jobin/shared';
import { PrismaService } from '../prisma/prisma.service';
import { SupabaseService } from '../supabase/supabase.service';
import type { AuthUser } from './auth.decorators';

export interface AuthTokens {
  accessToken: string | null;
  refreshToken: string | null;
  user: AuthUser;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly supabase: SupabaseService,
  ) {}

  async signup(dto: SignupDto): Promise<AuthTokens> {
    const { data, error } = await this.supabase.getAnonClient().auth.signUp({
      email: dto.email,
      password: dto.password,
    });

    if (error) {
      if (error.message.toLowerCase().includes('already registered')) {
        throw new ConflictException('An account with this email already exists');
      }
      throw new BadRequestException(error.message);
    }

    if (!data.user) {
      throw new BadRequestException('Unable to create user account');
    }

    const user = await this.prisma.user.upsert({
      where: { id: data.user.id },
      update: { email: data.user.email ?? dto.email },
      create: {
        id: data.user.id,
        email: data.user.email ?? dto.email,
        role: 'user',
      },
      select: { id: true, email: true, role: true },
    });

    return {
      accessToken: data.session?.access_token ?? null,
      refreshToken: data.session?.refresh_token ?? null,
      user,
    };
  }

  async login(dto: LoginDto): Promise<AuthTokens> {
    const { data, error } = await this.supabase.getAnonClient().auth.signInWithPassword({
      email: dto.email,
      password: dto.password,
    });

    if (error || !data.user || !data.session) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const user = await this.prisma.user.upsert({
      where: { id: data.user.id },
      update: { email: data.user.email ?? dto.email },
      create: {
        id: data.user.id,
        email: data.user.email ?? dto.email,
        role: 'user',
      },
      select: { id: true, email: true, role: true },
    });

    return {
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      user,
    };
  }

  async refresh(refreshToken: string): Promise<AuthTokens> {
    const { data, error } = await this.supabase.getAnonClient().auth.refreshSession({
      refresh_token: refreshToken,
    });

    if (error || !data.user || !data.session) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const user = await this.prisma.user.upsert({
      where: { id: data.user.id },
      update: {},
      create: {
        id: data.user.id,
        email: data.user.email ?? '',
        role: 'user',
      },
      select: { id: true, email: true, role: true },
    });

    return {
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      user,
    };
  }

  async logout(accessToken: string): Promise<void> {
    await this.supabase.getAdminClient().auth.admin.signOut(accessToken);
  }

  async deleteAccount(userId: string): Promise<void> {
    await this.prisma.submission.deleteMany({ where: { userId } });
    await this.prisma.user.deleteMany({ where: { id: userId } });
    if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
      await this.supabase.getAdminClient().auth.admin.deleteUser(userId);
    }
  }

  async verifyAccessToken(token: string): Promise<AuthUser> {
    const { data, error } = await this.supabase.getAnonClient().auth.getUser(token);
    if (error || !data.user) {
      throw new UnauthorizedException('Invalid or expired access token');
    }

    const user = await this.prisma.user.upsert({
      where: { id: data.user.id },
      update: {},
      create: {
        id: data.user.id,
        email: data.user.email ?? '',
        role: 'user',
      },
      select: { id: true, email: true, role: true, suspended: true },
    });

    if (user.suspended) {
      throw new UnauthorizedException('Account has been suspended');
    }

    return { id: user.id, email: user.email, role: user.role };
  }
}
