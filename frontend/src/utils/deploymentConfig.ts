export function validateBuildApiBase(value: string): void {
  const invalid = () => { throw new Error('Production VITE_API_URL/VITE_API_BASE_URL must be /api (same-origin proxy) or a public HTTPS API URL.'); };
  if (/[\s?#*]/.test(value) || value.startsWith('//')) return invalid();
  if (value === '/api' || value === '/api/') return;
  if (value.startsWith('/')) return invalid();
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/\.$/, '');
    if (url.protocol !== 'https:' || url.username || url.password || !host
      || host === 'localhost' || host.endsWith('.localhost') || /^127\./.test(host)
      || host.startsWith('[::ffff:7f') || ['0.0.0.0', '[::1]', '[::]', '[::ffff:0:0]'].includes(host)) return invalid();
  } catch { return invalid(); }
}
