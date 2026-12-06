import { Inject, Injectable, Optional } from '@nestjs/common';
import type { CheckResult, ExtractedJob } from '@jobin/shared';
import * as tls from 'node:tls';
import { SsrfGuard } from '../../ingestion/ssrf.guard';
import { CACHE_TTLS, type VerificationChecker } from '../framework/checker-metadata';
import { extractDomainFromUrl } from '../utils/domain.util';

export const SSL_INSPECTOR = Symbol('SSL_INSPECTOR');

export interface SslCertInfo {
  valid: boolean;
  issuer: string | null;
  validTo: string | null;
}

export interface ISslInspector {
  inspect(domain: string): Promise<SslCertInfo>;
}

@Injectable()
export class NodeSslInspector implements ISslInspector {
  constructor(private readonly ssrfGuard: SsrfGuard) {}

  async inspect(domain: string): Promise<SslCertInfo> {
    const { pinnedIp } = await this.ssrfGuard.resolveAndValidate(`https://${domain}`);

    return new Promise((resolve, reject) => {
      const socket = tls.connect(
        {
          host: pinnedIp.address,
          port: 443,
          servername: domain,
          rejectUnauthorized: false,
          timeout: 5000,
        },
        () => {
          const cert = socket.getPeerCertificate();
          const authorized = socket.authorized;
          socket.end();
          const rawIssuer = cert?.issuer?.O || cert?.issuer?.CN;
          const issuer = Array.isArray(rawIssuer) ? rawIssuer.join(', ') : (rawIssuer ?? null);
          resolve({
            valid: authorized,
            issuer,
            validTo: cert?.valid_to || null,
          });
        },
      );
      socket.on('timeout', () => {
        socket.destroy();
        reject(new Error('TLS inspection timed out'));
      });
      socket.on('error', (err) => reject(err));
    });
  }
}

@Injectable()
export class SslCertificateChecker implements VerificationChecker {
  readonly name = 'ssl-certificate-checker';
  readonly category = 'website' as const;
  readonly cacheTtlMs = CACHE_TTLS.SSL;

  constructor(
    @Optional()
    @Inject(SSL_INSPECTOR)
    private readonly sslInspector?: ISslInspector,
  ) {}

  getCacheKey(job: ExtractedJob): string | null {
    return extractDomainFromUrl(job.website);
  }

  async run(job: ExtractedJob): Promise<CheckResult> {
    const domain = extractDomainFromUrl(job.website);
    if (!domain) {
      return {
        category: 'website',
        name: this.name,
        status: 'not_applicable',
        riskContribution: 0,
        evidence: 'No website domain available for SSL/TLS inspection.',
        source: 'tls-handshake',
      };
    }

    if (!this.sslInspector) {
      return {
        category: 'website',
        name: this.name,
        status: 'incomplete',
        riskContribution: 0,
        evidence: 'SSL inspector not configured.',
        source: 'tls-handshake',
      };
    }

    const cert = await this.sslInspector.inspect(domain);
    if (!cert.valid) {
      return {
        category: 'website',
        name: this.name,
        status: 'failed',
        riskContribution: 25,
        evidence: `TLS certificate for ${domain} is invalid or untrusted.`,
        source: 'tls-handshake',
        details: { domain, issuer: cert.issuer, validTo: cert.validTo },
      };
    }

    return {
      category: 'website',
      name: this.name,
      status: 'passed',
      riskContribution: 0,
      evidence: `Valid TLS certificate for ${domain} (issuer: ${cert.issuer ?? 'unknown'}, expires: ${cert.validTo ?? 'unknown'}).`,
      source: 'tls-handshake',
      details: { domain, issuer: cert.issuer, validTo: cert.validTo },
    };
  }
}
