import { describe, expect, it } from 'vitest';
import { SsrfBlockedError, SsrfGuard } from '../src/ingestion/ssrf.guard';

describe('SsrfGuard', () => {
  it('blocks AWS/cloud metadata IP http://169.254.169.254', async () => {
    const guard = new SsrfGuard();
    await expect(guard.resolveAndValidate('http://169.254.169.254/latest/meta-data/')).rejects.toThrow(
      SsrfBlockedError,
    );
  });

  it('blocks loopback, private IPv4, CGNAT, and IPv6 local addresses', async () => {
    const guard = new SsrfGuard();
    const blockedUrls = [
      'http://127.0.0.1/admin',
      'http://localhost:80/secret',
      'http://10.0.0.5/internal',
      'http://172.16.0.1/',
      'http://192.168.1.1/',
      'http://100.64.0.1/',
      'http://[::1]/',
      'http://[::ffff:169.254.169.254]/',
      'http://metadata.google.internal/computeMetadata/v1/',
      'ftp://example.com/file.txt',
      'http://user:pass@example.com/',
      'http://93.184.216.34:8080/',
    ];

    for (const url of blockedUrls) {
      await expect(guard.resolveAndValidate(url)).rejects.toThrow(SsrfBlockedError);
    }
  });

  it('blocks hostnames whose DNS resolves to a private IP (DNS rebinding defense)', async () => {
    const guard = new SsrfGuard(async () => [{ address: '169.254.169.254', family: 4 }]);
    await expect(guard.resolveAndValidate('https://evil-rebind.example.com/job')).rejects.toThrow(
      SsrfBlockedError,
    );
  });

  it('allows valid public URLs resolving to public IPs', async () => {
    const guard = new SsrfGuard(async () => [{ address: '93.184.216.34', family: 4 }]);
    const result = await guard.resolveAndValidate('https://example.com/careers/engineer');
    expect(result.pinnedIp.address).toBe('93.184.216.34');
    expect(result.url.hostname).toBe('example.com');
  });
});
