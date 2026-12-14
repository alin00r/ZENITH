export interface OrderSummary {
  reference_hint: string;
  status: string;
  created_at: string;
  items: {
    name_ar: string;
    name_en: string;
    volume_ml: number;
    quantity: number;
    product: { slug: string; images: { upload_id: string }[] };
  }[];
}
