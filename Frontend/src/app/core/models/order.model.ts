export interface Order {
  id: string;
  reference: string;
  status: string;
  payment_method: string;
  payment_status: string;
  customer_name: string;
  phone: string;
  address: string;
  city: string | null;
  notes: string | null;
  governorate_code: string;
  governorate_name_en: string;
  governorate_name_ar: string;
  subtotal: number;
  shipping_fee: number;
  total: number;
  recipient: { recipient: string; display_name: string } | null;
  deadline: string;
  courier_name: string | null;
  tracking_reference: string | null;
  cancellation_reason: string | null;
  created_at: string;
  updated_at: string;
  items: {
    id: string;
    variant_id: string;
    name_en: string;
    name_ar: string;
    format: string;
    volume_ml: number;
    unit_price: number;
    quantity: number;
    line_total: number;
    product?: { slug: string; images: { upload_id: string }[] } | null;
  }[];
  receipts: {
    id: string;
    upload_id: string;
    state: string;
    reason: string | null;
    created_at: string;
    reviewed_at: string | null;
  }[];
  history?: { id: string; to_status: string; reason: string | null; created_at: string }[];
  payments?: {
    id: string;
    kind: string;
    amount: number;
    reference: string | null;
    occurred_at: string;
  }[];
  guest_access_token?: string;
}
