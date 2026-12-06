export const FREE_EMAIL_PROVIDERS = new Set([
  'gmail.com',
  'yahoo.com',
  'yahoo.co.in',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'aol.com',
  'icloud.com',
  'protonmail.com',
  'proton.me',
  'rediffmail.com',
  'mail.com',
  'yandex.com',
]);

export const DISPOSABLE_EMAIL_DOMAINS = new Set([
  'mailinator.com',
  'guerrillamail.com',
  '10minutemail.com',
  'tempmail.com',
  'throwawaymail.com',
  'yopmail.com',
  'trashmail.com',
  'getnada.com',
  'sharklasers.com',
  'dispostable.com',
]);

export const URL_SHORTENER_DOMAINS = new Set([
  'bit.ly',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'ow.ly',
  'is.gd',
  'rb.gy',
  'cutt.ly',
  'shorturl.at',
]);

export const FREE_SITE_BUILDER_DOMAINS = [
  'wixsite.com',
  'blogspot.com',
  'wordpress.com',
  'sites.google.com',
  'weebly.com',
  'carrd.co',
  'netlify.app',
  'vercel.app',
  'herokuapp.com',
  'github.io',
];

export const KNOWN_BRAND_DOMAINS = [
  'google.com',
  'microsoft.com',
  'amazon.com',
  'apple.com',
  'meta.com',
  'netflix.com',
  'linkedin.com',
  'paypal.com',
  'infosys.com',
  'tcs.com',
  'wipro.com',
  'accenture.com',
  'flipkart.com',
  'deloitte.com',
  'ibm.com',
  'oracle.com',
  'salesforce.com',
];

const CONFUSABLE_CHAR_MAP: Record<string, string> = {
  '0': 'o',
  '1': 'l',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  '\u0430': 'a', // Cyrillic а
  '\u0435': 'e', // Cyrillic е
  '\u043e': 'o', // Cyrillic о
  '\u0440': 'p', // Cyrillic р
  '\u0441': 'c', // Cyrillic с
  '\u0445': 'x', // Cyrillic х
  '\u0456': 'i', // Cyrillic і
  '\u0443': 'y', // Cyrillic у
};

export function extractDomainFromEmail(email: string | null): string | null {
  if (!email || !email.includes('@')) return null;
  const domain = email.split('@')[1]?.trim().toLowerCase();
  return domain || null;
}

export function extractDomainFromUrl(rawUrl: string | null): string | null {
  if (!rawUrl) return null;
  try {
    const normalized = rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`;
    const host = new URL(normalized).hostname.toLowerCase();
    return host.replace(/^www\./, '') || null;
  } catch {
    return null;
  }
}

export function normalizeConfusables(input: string): string {
  return Array.from(input.toLowerCase())
    .map((ch) => CONFUSABLE_CHAR_MAP[ch] ?? ch)
    .join('');
}

export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i]![0] = i;
  for (let j = 0; j <= n; j += 1) dp[0]![j] = j;

  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i]![j] = Math.min(
        dp[i - 1]![j]! + 1,
        dp[i]![j - 1]! + 1,
        dp[i - 1]![j - 1]! + cost,
      );
    }
  }
  return dp[m]![n]!;
}
