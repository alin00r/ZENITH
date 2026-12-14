import { createHash, createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';

const scrypt = (password: string, salt: string): Promise<Buffer> => new Promise((resolve, reject) =>
  scryptCallback(password, salt, 64, { N: 65536, r: 8, p: 1, maxmem: 128 * 1024 * 1024 }, (error, key) => error ? reject(error) : resolve(key)));
export const hash = (value: string): string => createHash('sha256').update(value).digest('hex');
export const token = (): string => randomBytes(32).toString('hex');
export const guestToken = (secret: string, nonce: string, replay: string): string =>
  createHmac('sha256', secret).update(`${nonce}:${replay}`).digest('hex');
export async function passwordHash(password: string): Promise<string> {
  const salt = token();
  const key = await scrypt(password, salt);
  return `scrypt:${salt}:${key.toString('hex')}`;
}
export async function passwordMatches(password: string, encoded: string): Promise<boolean> {
  const [, salt, digest] = encoded.split(':');
  const actual = await scrypt(password, salt);
  const expected = Buffer.from(digest, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
