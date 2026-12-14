export interface Checkout {
  items: { variant_id: string; quantity: number }[];
  customer_name: string;
  phone: string;
  governorate_code: string;
  city: string;
  address: string;
  notes: string;
  payment_method: string;
}
