export interface SupabaseUrlValidation {
  valid: boolean;
  normalizedUrl?: string;
  error?: string;
}

const IPV4_REGEX = /^\d{1,3}(\.\d{1,3}){3}$/;

function isPrivateOrLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower === '[::1]' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower.endsWith('.localhost')
  ) {
    return true;
  }

  if (lower.startsWith('[') && lower.endsWith(']')) {
    return true;
  }

  if (IPV4_REGEX.test(lower)) {
    const parts = lower.split('.').map((n) => Number(n));
    if (parts.some((n) => Number.isNaN(n) || n > 255)) return true;
    const [a, b] = parts;
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return true; // Block raw IPv4 literals for Supabase endpoints
  }

  return false;
}

export function validateSupabaseUrl(rawUrl: string): SupabaseUrlValidation {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'Project URL Supabase wajib diisi.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Format Project URL Supabase tidak valid.' };
  }

  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      error: 'Project URL Supabase harus menggunakan protokol HTTPS (https://...).',
    };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, error: 'URL tidak boleh menyertakan kredensial userinfo.' };
  }

  if (!parsed.hostname.includes('.') || isPrivateOrLocalHostname(parsed.hostname)) {
    return {
      valid: false,
      error: 'Hostname tidak diizinkan. Gunakan domain proyek Supabase publik yang valid.',
    };
  }

  return {
    valid: true,
    normalizedUrl: parsed.origin,
  };
}

export function validateBucketName(bucket: string): boolean {
  return /^[a-z0-9][a-z0-9._-]{1,61}[a-z0-9]$/.test(bucket.trim());
}

export function maskSecretKey(secret: string): string {
  const trimmed = secret.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 10) return '••••••••';
  return `${trimmed.slice(0, 6)}••••••••${trimmed.slice(-4)}`;
}
