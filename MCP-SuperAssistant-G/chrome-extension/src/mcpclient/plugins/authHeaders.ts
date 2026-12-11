/**
 * Build sanitized HTTP headers for MCP transports (Streamable HTTP & SSE),
 * merging optional custom headers with a Bearer token when provided.
 */
export function buildAuthHeaders(
  headers?: Record<string, string>,
  bearerToken?: string,
): Record<string, string> {
  const result: Record<string, string> = {};

  if (headers && typeof headers === 'object') {
    for (const [rawKey, rawValue] of Object.entries(headers)) {
      const key = rawKey.trim();
      const value = typeof rawValue === 'string' ? rawValue.trim() : '';
      if (key && value) {
        result[key] = value;
      }
    }
  }

  const trimmedToken = typeof bearerToken === 'string' ? bearerToken.trim() : '';
  if (trimmedToken) {
    const hasExplicitAuth = Object.keys(result).some(k => k.toLowerCase() === 'authorization');
    if (!hasExplicitAuth) {
      const normalized = trimmedToken.replace(/^bearer\s+/i, '').trim();
      if (normalized) {
        result['Authorization'] = `Bearer ${normalized}`;
      }
    }
  }

  return result;
}
