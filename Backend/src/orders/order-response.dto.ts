import { ItemRow, OrderRow } from './order.types';

export class OrderItemResponseDto implements ItemRow {
  id!: string;
  order_id!: string;
  variant_id!: string;
  name_en!: string;
  name_ar!: string;
  sku!: string;
  format!: string;
  volume_ml!: number;
  unit_price!: number;
  quantity!: number;
  line_total!: number;
  product!: { slug: string; images: { upload_id: string }[] } | null;
}
export class ReceiptResponseDto {
  id!: string;
  upload_id!: string;
  state!: string;
  reason!: string | null;
  created_at!: Date;
  reviewed_at!: Date | null;
}
export class RecipientResponseDto {
  recipient!: string;
  display_name!: string;
}
// Every field is populated from an explicit safe SQL projection, never a stored credential record.
export class GuestOrderResponseDto implements OrderRow {
  id!: string;
  reference!: string;
  status!: string;
  payment_method!: string;
  payment_status!: string;
  customer_name!: string;
  phone!: string;
  address!: string;
  city!: string | null;
  notes!: string | null;
  governorate_code!: string;
  governorate_name_en!: string;
  governorate_name_ar!: string;
  subtotal!: number;
  shipping_fee!: number;
  total!: number;
  recipient!: RecipientResponseDto | null;
  deadline!: Date;
  courier_name!: string | null;
  tracking_reference!: string | null;
  cancellation_reason!: string | null;
  created_at!: Date;
  updated_at!: Date;
  items!: OrderItemResponseDto[];
  receipts!: ReceiptResponseDto[];
}
export class CheckoutResponseDto extends GuestOrderResponseDto {
  guest_access_token!: string;
}
