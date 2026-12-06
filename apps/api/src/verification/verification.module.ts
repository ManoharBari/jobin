import { Module } from '@nestjs/common';
import { IngestionModule } from '../ingestion/ingestion.module';
import {
  COMPANY_REGISTRY_PROVIDER,
  CompanyRegistryChecker,
  OpenCorporatesProvider,
} from './checkers/company-registry.checker';
import { CompanyComplaintsChecker } from './checkers/company-complaints.checker';
import { CompanyWebsitePresenceChecker } from './checkers/company-website-presence.checker';
import {
  DomainRdapChecker,
  PublicRdapProvider,
  RDAP_PROVIDER,
} from './checkers/domain-rdap.checker';
import { DomainTyposquattingChecker } from './checkers/domain-typosquatting.checker';
import {
  DNS_RESOLVER_ADAPTER,
  EmailDnsAuthChecker,
  NodeDnsResolverAdapter,
} from './checkers/email-dns-auth.checker';
import { EmailDomainChecker } from './checkers/email-domain.checker';
import { PhoneValidationChecker } from './checkers/phone-validation.checker';
import { RecruiterPresenceChecker } from './checkers/recruiter-presence.checker';
import { ScamReportsChecker } from './checkers/scam-reports.checker';
import {
  NodeSslInspector,
  SSL_INSPECTOR,
  SslCertificateChecker,
} from './checkers/ssl-certificate.checker';
import {
  GoogleSafeBrowsingProvider,
  URL_REPUTATION_PROVIDER,
  UrlReputationChecker,
} from './checkers/url-reputation.checker';
import { CACHE_STORE, InMemoryTtlCacheStore } from './framework/cache.store';
import { CircuitBreakerRegistry } from './framework/circuit-breaker';
import { SafeHttpClient } from './framework/safe-http.client';
import {
  VERIFICATION_CHECKERS,
  VerificationOrchestratorService,
} from './framework/verification-orchestrator.service';

const CHECKER_CLASSES = [
  EmailDomainChecker,
  EmailDnsAuthChecker,
  PhoneValidationChecker,
  DomainRdapChecker,
  SslCertificateChecker,
  UrlReputationChecker,
  DomainTyposquattingChecker,
  CompanyRegistryChecker,
  CompanyWebsitePresenceChecker,
  CompanyComplaintsChecker,
  RecruiterPresenceChecker,
  ScamReportsChecker,
];

@Module({
  imports: [IngestionModule],
  providers: [
    SafeHttpClient,
    CircuitBreakerRegistry,
    { provide: CACHE_STORE, useClass: InMemoryTtlCacheStore },
    { provide: DNS_RESOLVER_ADAPTER, useClass: NodeDnsResolverAdapter },
    { provide: RDAP_PROVIDER, useClass: PublicRdapProvider },
    { provide: SSL_INSPECTOR, useClass: NodeSslInspector },
    { provide: URL_REPUTATION_PROVIDER, useClass: GoogleSafeBrowsingProvider },
    { provide: COMPANY_REGISTRY_PROVIDER, useClass: OpenCorporatesProvider },
    ...CHECKER_CLASSES,
    {
      provide: VERIFICATION_CHECKERS,
      useFactory: (...checkers: InstanceType<(typeof CHECKER_CLASSES)[number]>[]) => checkers,
      inject: CHECKER_CLASSES,
    },
    VerificationOrchestratorService,
  ],
  exports: [VerificationOrchestratorService],
})
export class VerificationModule {}
