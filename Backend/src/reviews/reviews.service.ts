import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { CustomerReviewDto, SubmitReviewDto } from './reviews.dto';

const projection = `r.id,r.customer_name,r.text,r.rating,r.source,r.upload_id,r.poster_upload_id,r.active,r.display_order,r.created_at,
  CASE WHEN r.upload_id IS NULL THEN 'text' WHEN u.mime='video/mp4' THEN 'video' ELSE 'image' END AS media_type,
  CASE WHEN r.upload_id IS NOT NULL THEN '/api/uploads/public/'||r.upload_id ELSE NULL END AS media_url,
  CASE WHEN r.poster_upload_id IS NOT NULL THEN '/api/uploads/public/'||r.poster_upload_id ELSE NULL END AS poster_url`;

@Injectable()
export class ReviewsService {
  constructor(private readonly db: DataSource) {}
  list(admin = false) {
    return this.db.query(`SELECT ${projection} FROM customer_reviews r LEFT JOIN uploads u ON u.id=r.upload_id
      ${admin ? '' : 'WHERE r.active'} ORDER BY ${admin ? "(r.source='CUSTOMER' AND NOT r.active) DESC," : ''} r.display_order,r.created_at DESC,r.id LIMIT ${admin ? 600 : 60}`);
  }
  async submit(dto: SubmitReviewDto) {
    return this.db.transaction(async m => {
      await m.query("SELECT pg_advisory_xact_lock(hashtext('customer-reviews'))");
      const [count] = await m.query('SELECT count(*)::int n FROM customer_reviews');
      if (count.n >= 500) throw new BadRequestException('Review submissions are temporarily full');
      const [review] = await m.query(`INSERT INTO customer_reviews(id,customer_name,text,rating,source,active,display_order)
        VALUES($1,$2,$3,$4,'CUSTOMER',true,0)
        RETURNING id,customer_name,text,rating,source,active,display_order,created_at`,
      [randomUUID(),dto.customer_name,dto.text,dto.rating]);
      return { ...review, upload_id: null, poster_upload_id: null, media_type: 'text', media_url: null, poster_url: null };
    });
  }
  async save(dto: CustomerReviewDto, id?: string) {
    return this.db.transaction(async m => {
      await m.query("SELECT pg_advisory_xact_lock(hashtext('customer-reviews'))");
      if (!dto.upload_id && (dto.text.trim().length < 10 || dto.poster_upload_id))
        throw new BadRequestException('A text review needs at least 10 characters and cannot have a video cover');
      const uploads = await m.query(`SELECT id,mime FROM uploads WHERE kind='PUBLIC' AND id=ANY($1::uuid[]) FOR SHARE`,
        [[dto.upload_id, ...(dto.poster_upload_id ? [dto.poster_upload_id] : [])]]) as { id: string; mime: string }[];
      if (dto.upload_id && !uploads.some(u => u.id === dto.upload_id && ['image/webp','video/mp4'].includes(u.mime)))
        throw new BadRequestException('Choose an uploaded review image or MP4 video');
      if (dto.poster_upload_id && !uploads.some(u => u.id === dto.poster_upload_id && u.mime === 'image/webp'))
        throw new BadRequestException('The video cover must be an image');
      if (!id) {
        const [count] = await m.query('SELECT count(*)::int n FROM customer_reviews');
        if (count.n >= 600) throw new BadRequestException('Maximum 600 saved customer reviews');
      }
      const values = [id || randomUUID(),dto.customer_name.trim(),dto.text.trim(),dto.upload_id || null,dto.poster_upload_id || null,dto.active,dto.display_order];
      const rows = id ? await m.query(`UPDATE customer_reviews SET customer_name=$2,text=$3,upload_id=$4,poster_upload_id=$5,
        active=$6,display_order=$7,rating=CASE WHEN $8 THEN $9::integer ELSE rating END,updated_at=now() WHERE id=$1 RETURNING id`, [...values,dto.rating !== undefined,dto.rating ?? null])
        : await m.query(`INSERT INTO customer_reviews(id,customer_name,text,upload_id,poster_upload_id,active,display_order,rating)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`, [...values,dto.rating ?? null]);
      if (!rows.length) throw new NotFoundException('Review not found');
      return rows[0];
    });
  }
  async remove(id: string) {
    const rows = await this.db.query('DELETE FROM customer_reviews WHERE id=$1 RETURNING id',[id]);
    if (!rows.length) throw new NotFoundException('Review not found');
  }
}
