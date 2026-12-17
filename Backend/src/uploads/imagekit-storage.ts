import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'node:crypto';

export type MediaKind = 'PUBLIC' | 'RECEIPT';
export interface RemoteFile { fileId: string }

const UPLOAD_API = 'https://upload.imagekit.io/api/v1/files/upload';
const FILES_API = 'https://api.imagekit.io/v1/files';
const KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:webp|mp4)$/;
const FOLDERS: Record<MediaKind, string> = { PUBLIC: 'zenith/public', RECEIPT: 'zenith/receipts' };
const TIMEOUT_MS = 30000;
const RECOVERY_ATTEMPTS = 3;
const MAX_RECEIPT_BYTES = 25_000_000;

/** Never include keys, signed URLs or provider bodies in errors: they reach clients and logs. */
const unavailable = (): ServiceUnavailableException => new ServiceUnavailableException('Media storage unavailable');
const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

@Injectable()
export class ImageKitStorage {
  private readonly logger = new Logger('ImageKit');
  constructor(private readonly config: ConfigService) {}

  enabled(): boolean { return this.config.get<string>('MEDIA_STORAGE') === 'imagekit'; }

  private privateKey(): string {
    const key = this.config.get<string>('IMAGEKIT_PRIVATE_KEY');
    if (!key) throw unavailable();
    return key;
  }
  private endpoint(): string {
    const endpoint = this.config.get<string>('IMAGEKIT_URL_ENDPOINT');
    if (!endpoint || !/^https:\/\/ik\.imagekit\.io\/[A-Za-z0-9_-]+\/?$/.test(endpoint)) throw unavailable();
    return endpoint.replace(/\/+$/, '');
  }
  private auth(): string { return 'Basic ' + Buffer.from(`${this.privateKey()}:`).toString('base64'); }
  private path(key: string, kind: MediaKind): string {
    if (!KEY.test(key) || !(kind in FOLDERS)) throw new Error('Invalid media key');
    return `${FOLDERS[kind]}/${key}`;
  }

  /** Public media gets a stable CDN URL; receipts get a short-lived signed URL for server-side use only. */
  url(key: string, kind: MediaKind, expiresInSeconds = 60): string {
    const path = this.path(key, kind);
    const url = `${this.endpoint()}/${path}`;
    if (kind === 'PUBLIC') return url;
    const expires = Math.floor(Date.now() / 1000) + Math.max(1, Math.floor(expiresInSeconds));
    const signature = createHmac('sha1', this.privateKey()).update(path + expires).digest('hex');
    return `${url}?ik-t=${expires}&ik-s=${signature}`;
  }

  /** Uploads without overwriting. A lost acknowledgement is recovered by finding the same exact filename. */
  async upload(data: Buffer, key: string, mime: string, kind: MediaKind, recover = false): Promise<RemoteFile> {
    const path = this.path(key, kind);
    if (recover) { const existing = await this.find(key, kind); if (existing) return existing; }
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(data)], { type: mime }), key);
    form.append('fileName', key);
    form.append('folder', `/${FOLDERS[kind]}`);
    form.append('useUniqueFileName', 'false');
    form.append('overwriteFile', 'false');
    form.append('isPrivateFile', kind === 'RECEIPT' ? 'true' : 'false');
    try {
      const response = await fetch(UPLOAD_API, { method: 'POST', headers: { Authorization: this.auth() }, body: form, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (response.ok) {
        const body = await response.json() as { fileId?: unknown; filePath?: unknown };
        if (typeof body.fileId === 'string' && body.fileId && (body.filePath === undefined || body.filePath === `/${path}`)) return { fileId: body.fileId };
      } else await response.body?.cancel();
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      this.logger.warn(JSON.stringify({ event: 'upload-unconfirmed', kind }));
    }
    for (let attempt = 0; attempt < RECOVERY_ATTEMPTS; attempt++) {
      if (attempt) await sleep(500 * attempt);
      const existing = await this.find(key, kind);
      if (existing) return existing;
    }
    throw unavailable();
  }

  /** Finds a file by exact path, rejecting metadata whose privacy does not match its kind. */
  async find(key: string, kind: MediaKind): Promise<RemoteFile | null> {
    const path = this.path(key, kind);
    const query = new URLSearchParams({ type: 'file', path: `/${FOLDERS[kind]}`, searchQuery: `name = "${key}"`, limit: '10' });
    let files: { fileId?: unknown; filePath?: unknown; isPrivateFile?: unknown }[];
    try {
      const response = await fetch(`${FILES_API}?${query}`, { headers: { Authorization: this.auth() }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!response.ok) { await response.body?.cancel(); throw unavailable(); }
      files = await response.json() as typeof files;
    } catch { throw unavailable(); }
    if (!Array.isArray(files)) throw unavailable();
    const match = files.find(file => file.filePath === `/${path}`);
    if (!match) return null;
    if (typeof match.fileId !== 'string' || !match.fileId || match.isPrivateFile !== (kind === 'RECEIPT')) throw unavailable();
    return { fileId: match.fileId };
  }

  /** Downloads private media through an internal signed URL; the URL never leaves the backend. */
  async read(key: string, kind: MediaKind): Promise<Buffer> {
    try {
      const response = await fetch(this.url(key, kind, 60), { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!response.ok) { await response.body?.cancel(); throw unavailable(); }
      const length = Number(response.headers.get('content-length') ?? 0);
      if (length > MAX_RECEIPT_BYTES) { await response.body?.cancel(); throw unavailable(); }
      const data = Buffer.from(await response.arrayBuffer());
      if (!data.length || data.length > MAX_RECEIPT_BYTES) throw unavailable();
      return data;
    } catch { throw unavailable(); }
  }

  /** Deletes a remote file; an already missing file counts as removed. */
  async remove(fileId: string): Promise<void> {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(fileId)) throw new Error('Invalid remote file id');
    let response: Response;
    try {
      response = await fetch(`${FILES_API}/${encodeURIComponent(fileId)}`, { method: 'DELETE', headers: { Authorization: this.auth() }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch { throw unavailable(); }
    await response.body?.cancel();
    if (!response.ok && response.status !== 404) throw unavailable();
  }
}
