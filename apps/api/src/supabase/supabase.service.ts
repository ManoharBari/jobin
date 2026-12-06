import { Injectable, Logger } from '@nestjs/common';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

@Injectable()
export class SupabaseService {
  private readonly logger = new Logger(SupabaseService.name);
  readonly bucketName = process.env.SUPABASE_STORAGE_BUCKET || 'job-uploads';
  private anonClient: SupabaseClient | null = null;
  private adminClient: SupabaseClient | null = null;

  getAnonClient(): SupabaseClient {
    if (!this.anonClient) {
      const url = process.env.SUPABASE_URL;
      const anonKey = process.env.SUPABASE_ANON_KEY;
      if (!url || !anonKey) {
        throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY must be configured');
      }
      this.anonClient = createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
    }
    return this.anonClient;
  }

  getAdminClient(): SupabaseClient {
    if (!this.adminClient) {
      const url = process.env.SUPABASE_URL;
      const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (!url || !serviceKey) {
        throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured');
      }
      this.adminClient = createClient(url, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
    }
    return this.adminClient;
  }

  async uploadFile(
    submissionId: string,
    file: Express.Multer.File,
  ): Promise<string | null> {
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      this.logger.warn('Supabase Storage credentials not configured; skipping file upload.');
      return null;
    }

    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `submissions/${submissionId}/${safeName}`;

    const { error } = await this.getAdminClient()
      .storage.from(this.bucketName)
      .upload(path, file.buffer, {
        contentType: file.mimetype,
        upsert: true,
      });

    if (error) {
      throw new Error(`Supabase Storage upload failed: ${error.message}`);
    }

    return path;
  }
}
