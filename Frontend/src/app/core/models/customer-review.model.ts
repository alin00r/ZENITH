export interface CustomerReview {
  id: string;
  customer_name: string;
  text: string;
  upload_id: string | null;
  rating: number | null;
  source: 'ADMIN' | 'CUSTOMER';
  poster_upload_id: string | null;
  media_type: 'image' | 'video' | 'text';
  media_url: string | null;
  poster_url: string | null;
  active: boolean;
  display_order: number;
  created_at: string;
}
