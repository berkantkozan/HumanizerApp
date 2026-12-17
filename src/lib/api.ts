const API_BASE_STORAGE_KEY = 'kalem-api-base-url';

export function getStoredApiBaseUrl(): string {
  try {
    return localStorage.getItem(API_BASE_STORAGE_KEY)?.trim() || '';
  } catch {
    return '';
  }
}

export function setStoredApiBaseUrl(url: string): void {
  const cleaned = url.trim().replace(/\/+$/, '');
  try {
    if (cleaned) {
      localStorage.setItem(API_BASE_STORAGE_KEY, cleaned);
    } else {
      localStorage.removeItem(API_BASE_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getApiBaseUrl(): string {
  const stored = getStoredApiBaseUrl();
  if (stored) return stored;
  const envUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  if (envUrl) return envUrl.replace(/\/+$/, '');
  if (
    typeof window !== 'undefined' &&
    (window.location.hostname.endsWith('.github.io') ||
      window.location.hostname.endsWith('.hf.space'))
  ) {
    return 'https://humanizerapp-i4hz.onrender.com';
  }
  return '';
}

export function apiUrl(path: string): string {
  const base = getApiBaseUrl();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return base ? `${base}${normalizedPath}` : normalizedPath;
}
