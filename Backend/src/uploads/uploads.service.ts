import { BadRequestException, Injectable, Logger, NotFoundException, PayloadTooLargeException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';
import sharp from 'sharp';
import { DataSource, QueryFailedError } from 'typeorm';
import type { ImageMetadata } from '../payments/payments.service';
import { ImageKitStorage, MediaKind } from './imagekit-storage';
import { reviewVideoMetadata } from './review-video';

export interface UploadRow { id: string; storage_key: string; kind: MediaKind; order_id: string | null; mime: string; bytes: number; imagekit_file_id: string | null }
export interface PublicUpload { id: string; mime: string; bytes: number; width: number; height: number }
export type LocalMedia = { type: 'local'; path: string; size: number; mime: string } | { type: 'remote'; url: string };

const KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:webp|mp4)$/;
const INPUT_FORMATS = new Set(['jpeg', 'png', 'webp']);
const CLEANUP_BATCH = 100;

@Injectable()
export class UploadsService {
  private readonly logger = new Logger('Uploads');
  private readonly root: string;
  constructor(private readonly config: ConfigService, private readonly db: DataSource, private readonly remote: ImageKitStorage) {
    this.root = resolve(this.config.getOrThrow<string>('STORAGE_PATH'));
  }

  private localPath(key: string): string {
    if (!KEY.test(key)) throw new NotFoundException('Upload not found');
    const path = resolve(this.root, key), rel = relative(this.root, path);
    if (!rel || rel.startsWith('..') || isAbsolute(rel)) throw new NotFoundException('Upload not found');
    return path;
  }

  /** Decodes a bounded single-frame JPEG/PNG/WebP and re-encodes it as WebP, dropping metadata. */
  async image(input: Buffer): Promise<{ data: Buffer; width: number; height: number }> {
    if (!input?.length) throw new BadRequestException('Image file required');
    if (input.length > this.config.getOrThrow<number>('UPLOAD_MAX_BYTES')) throw new PayloadTooLargeException('Image exceeds the upload size limit');
    const maxPixels = this.config.getOrThrow<number>('UPLOAD_MAX_PIXELS'), maxSide = this.config.getOrThrow<number>('UPLOAD_MAX_DIMENSION');
    const options = { limitInputPixels: maxPixels, failOn: 'error' as const };
    const meta = await sharp(input, options).metadata().catch(() => null);
    if (!meta) { throw new BadRequestException('Unsupported or corrupt image; use JPEG, PNG or WebP'); }
    if (!meta.format || !INPUT_FORMATS.has(meta.format)) throw new BadRequestException('Unsupported image type; use JPEG, PNG or WebP');
    if ((meta.pages ?? 1) > 1) throw new BadRequestException('Animated or multi-page images are not supported');
    if (!meta.width || !meta.height || meta.width > maxSide || meta.height > maxSide || meta.width * meta.height > maxPixels) throw new BadRequestException('Image dimensions exceed the allowed limits');
    try {
      const { data, info } = await sharp(input, options).rotate().webp({ quality: 85 }).toBuffer({ resolveWithObject: true });
      return { data, width: info.width, height: info.height };
    } catch { throw new BadRequestException('Unsupported or corrupt image; use JPEG, PNG or WebP'); }
  }

  /** Stores a validated image, then runs persist; a failed persist removes the new media unless it may be committed. */
  async save<T>(input: Buffer, persist: (image: ImageMetadata) => Promise<T>, kind: MediaKind = 'PUBLIC'): Promise<T> {
    const image = await this.image(input);
    return this.store(image.data, 'webp', 'image/webp', image.width, image.height, kind, persist);
  }

  async saveVideo<T>(input: Buffer, persist: (video: ImageMetadata) => Promise<T>): Promise<T> {
    const { width, height } = reviewVideoMetadata(input);
    return this.store(input, 'mp4', 'video/mp4', width, height, 'PUBLIC', persist);
  }

  private async store<T>(data: Buffer, ext: 'webp' | 'mp4', mime: string, width: number, height: number, kind: MediaKind, persist: (meta: ImageMetadata) => Promise<T>): Promise<T> {
    const id = randomUUID(), storage_key = `${id}.${ext}`;
    let imagekit_file_id: string | null = null;
    if (this.remote.enabled()) imagekit_file_id = (await this.remote.upload(data, storage_key, mime, kind)).fileId;
    else {
      try { await mkdir(this.root, { recursive: true }); await writeFile(this.localPath(storage_key), data, { flag: 'wx' }); }
      catch { throw new ServiceUnavailableException('Media storage unavailable'); }
    }
    try {
      return await persist({ id, storage_key, mime, bytes: data.length, width, height, imagekit_file_id });
    } catch (error) {
      await this.compensate(id, storage_key, imagekit_file_id);
      throw error;
    }
  }

  /** Removes media only when the database confirms no row references it; ambiguity retains it for reconciliation. */
  private async compensate(id: string, key: string, fileId: string | null): Promise<void> {
    try {
      if ((await this.db.query('SELECT 1 FROM uploads WHERE id=$1', [id]) as unknown[]).length) return;
    } catch {
      this.logger.warn(JSON.stringify({ event: 'compensation-deferred', id }));
      return;
    }
    try {
      if (fileId) await this.remote.remove(fileId);
      else await unlink(this.localPath(key));
    } catch { this.logger.warn(JSON.stringify({ event: 'compensation-failed', id })); }
  }

  private insertPublic = async (meta: ImageMetadata): Promise<PublicUpload> => {
    await this.db.query(`INSERT INTO uploads(id,storage_key,kind,order_id,mime,bytes,width,height,imagekit_file_id) VALUES($1,$2,'PUBLIC',NULL,$3,$4,$5,$6,$7)`,
      [meta.id, meta.storage_key, meta.mime, meta.bytes, meta.width, meta.height, meta.imagekit_file_id ?? null]);
    return { id: meta.id, mime: meta.mime, bytes: meta.bytes, width: meta.width, height: meta.height };
  };

  createPublicImage(input: Buffer): Promise<PublicUpload> { return this.save(input, this.insertPublic); }

  /** Review media: H264 MP4 (by content or declared type) or a public image. */
  createReviewMedia(input: Buffer, declaredMime?: string): Promise<PublicUpload> {
    if (!input?.length) throw new BadRequestException('Media file required');
    const looksLikeMp4 = input.length >= 8 && input.toString('latin1', 4, 8) === 'ftyp';
    if (looksLikeMp4 || declaredMime === 'video/mp4') return this.saveVideo(input, this.insertPublic);
    return this.save(input, this.insertPublic);
  }

  /** Resolves public media for serving; receipts are never public. */
  async publicMedia(id: string): Promise<LocalMedia> {
    const [row] = await this.db.query("SELECT id,storage_key,kind,mime,bytes,imagekit_file_id FROM uploads WHERE id=$1 AND kind='PUBLIC'", [id]) as UploadRow[];
    if (!row) throw new NotFoundException('Upload not found');
    if (row.imagekit_file_id) return { type: 'remote', url: this.remote.url(row.storage_key, 'PUBLIC') };
    const path = this.localPath(row.storage_key);
    try { return { type: 'local', path, size: (await stat(path)).size, mime: row.mime }; }
    catch { throw new NotFoundException('Upload not found'); }
  }

  /** Reads a receipt only for its own order; callers authorize the order first. */
  async receipt(orderId: string, id: string): Promise<{ data: Buffer; mime: string }> {
    const [row] = await this.db.query("SELECT id,storage_key,kind,mime,imagekit_file_id FROM uploads WHERE id=$1 AND order_id=$2 AND kind='RECEIPT'", [id, orderId]) as UploadRow[];
    if (!row) throw new NotFoundException('Receipt not found');
    if (row.imagekit_file_id) return { data: await this.remote.read(row.storage_key, 'RECEIPT'), mime: row.mime };
    try { return { data: await readFile(this.localPath(row.storage_key)), mime: row.mime }; }
    catch { throw new NotFoundException('Receipt not found'); }
  }

  /**
   * Deletes public uploads older than the retention window that nothing references.
   * Each row is deleted inside a transaction; the media is removed before commit, so a failed
   * removal rolls back and keeps the metadata for the next run. Receipts are never removed.
   */
  async cleanup(): Promise<number> {
    const hours = this.config.getOrThrow<number>('ORPHAN_RETENTION_HOURS');
    const rows = await this.db.query(`SELECT u.id,u.storage_key,u.imagekit_file_id FROM uploads u
      WHERE u.kind='PUBLIC' AND u.created_at < now() - $1 * interval '1 hour'
        AND NOT EXISTS (SELECT 1 FROM product_images p WHERE p.upload_id=u.id)
        AND NOT EXISTS (SELECT 1 FROM scent_notes n WHERE n.upload_id=u.id)
        AND NOT EXISTS (SELECT 1 FROM customer_reviews r WHERE r.upload_id=u.id OR r.poster_upload_id=u.id)
      ORDER BY u.created_at LIMIT ${CLEANUP_BATCH}`, [hours]) as Pick<UploadRow, 'id' | 'storage_key' | 'imagekit_file_id'>[];
    let removed = 0, failed = 0;
    for (const row of rows) {
      try {
        const deleted = await this.db.transaction(async m => {
          const gone = await m.query(`DELETE FROM uploads u WHERE u.id=$1 AND u.kind='PUBLIC'
            AND NOT EXISTS (SELECT 1 FROM product_images p WHERE p.upload_id=u.id)
            AND NOT EXISTS (SELECT 1 FROM scent_notes n WHERE n.upload_id=u.id)
            AND NOT EXISTS (SELECT 1 FROM customer_reviews r WHERE r.upload_id=u.id OR r.poster_upload_id=u.id)
            RETURNING u.id`, [row.id]) as [unknown[], number] | unknown[];
          const count = Array.isArray(gone[0]) ? (gone as [unknown[], number])[1] : (gone as unknown[]).length;
          if (!count) return false;
          if (row.imagekit_file_id) await this.remote.remove(row.imagekit_file_id);
          else await unlink(this.localPath(row.storage_key)).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; });
          return true;
        });
        if (deleted) removed++;
      } catch (error) {
        // A new reference raced the delete: the foreign key keeps the upload.
        if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === '23503') continue;
        failed++;
      }
    }
    if (failed) throw new Error(`Orphan cleanup could not remove ${failed} upload(s); retrying later`);
    return removed;
  }
}
