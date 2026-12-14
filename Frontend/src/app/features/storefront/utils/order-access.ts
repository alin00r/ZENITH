import { SECRET } from '../../../shared/utils/validation.ts';

export function trackingCredentials(value: unknown): {
  reference: string;
  token: string;
} {
  const data = value as {
    reference?: string;
    token?: string;
  } | null;
  if (
    !data ||
    typeof data.reference !== 'string' ||
    typeof data.token !== 'string' ||
    !/^ZEN-(?:[0-9]{6,16}|[A-F0-9]{32})$/.test(data.reference) ||
    !SECRET.test(data.token)
  )
    throw new Error('Invalid order access file');
  return { reference: data.reference!, token: data.token! };
}

export function trackingPath(value: unknown): string {
  return `/track#${new URLSearchParams(trackingCredentials(value)).toString()}`;
}

export function credentialsFromTrackingLink(value: string, origin: string) {
  if (!value.trim() || value.length > 2048) throw new Error('Invalid tracking link');
  const url = new URL(value.trim(), origin);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.origin !== new URL(origin).origin ||
    url.pathname !== '/track' ||
    url.search ||
    url.username ||
    url.password
  )
    throw new Error('Invalid tracking link');
  // Keep the private token in the fragment, so it is not sent in URL requests or server logs
  const params = new URLSearchParams(url.hash.slice(1));
  if (params.getAll('reference').length !== 1 || params.getAll('token').length !== 1)
    throw new Error('Invalid tracking link');
  return trackingCredentials({ reference: params.get('reference'), token: params.get('token') });
}
