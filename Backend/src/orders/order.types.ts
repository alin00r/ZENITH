export interface OrderRow {
  id: string; reference: string; status: string; payment_method: string; payment_status: string;
  customer_name: string; phone: string; address: string; city: string | null; notes: string | null;
  governorate_code: string; governorate_name_en: string; governorate_name_ar: string;
  subtotal: number; shipping_fee: number; total: number; recipient: { recipient: string; display_name: string } | null;
  deadline: Date; courier_name: string | null; tracking_reference: string | null; cancellation_reason: string | null;
  created_at: Date; updated_at: Date;
}
export interface ItemRow {
  id: string; order_id: string; variant_id: string; name_en: string; name_ar: string; sku: string;
  format: string; volume_ml: number; unit_price: number; quantity: number; line_total: number;
}
// Deliberately excludes token hashes and idempotency data from all response projections.
export const orderColumns = `id,reference,status,payment_method,payment_status,customer_name,phone,address,city,notes,
  governorate_code,governorate_name_en,governorate_name_ar,subtotal,shipping_fee,total,recipient,deadline,
  courier_name,tracking_reference,cancellation_reason,created_at,updated_at`;
