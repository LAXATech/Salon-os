export type SalonRole = "salon_owner" | "salon_manager" | "salon_staff";
export type AppRole = SalonRole | "company_admin" | "super_admin";

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  preferred_language: "en" | "ta";
  preferred_theme: "light" | "dark" | "system";
  created_at: string;
}

export type CustomerFieldMode = "off" | "optional" | "required";

export interface CustomerFieldConfig {
  date_of_birth: CustomerFieldMode;
  address: CustomerFieldMode;
  gender: CustomerFieldMode;
  email: CustomerFieldMode;
  notes: CustomerFieldMode;
}

export interface EnabledModulesConfig {
  staff: boolean;
  inventory: boolean;
  marketing: boolean;
  gps_attendance: boolean;
}

export interface Salon {
  id: string;
  company_id: string | null;
  name: string;
  status: "active" | "suspended" | "archived";
  phone: string;
  email: string;
  address: string;
  gst_number: string;
  currency: string;
  default_tax_rate: number;
  default_tax_enabled?: boolean;
  latitude: number | null;
  longitude: number | null;
  geofence_radius_m: number;
  opening_time: string;
  closing_time: string;
  upi_id: string;
  counter_name: string;
  business_logo_url: string;
  instagram_url?: string;
  facebook_url?: string;
  youtube_url?: string;
  whatsapp_enabled: boolean;
  whatsapp_cloud_enabled?: boolean;
  stock_enabled: boolean;
  customer_field_config?: CustomerFieldConfig;
  enabled_modules?: EnabledModulesConfig;
  feature_flags: Record<string, boolean>;
  created_at: string;
}

export interface StaffCredential {
  id: string;
  salon_id: string;
  user_id: string;
  login_id: string;
  synthetic_email: string;
  display_name: string;
  allowed_features: AppFeatureKey[];
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface StaffPayout {
  id: string;
  salon_id: string;
  staff_user_id: string | null;
  staff_name: string;
  payout_date: string;
  amount: number;
  method: "cash" | "upi" | "card" | "bank";
  notes: string;
  created_at: string;
}

export interface DaybookEntry {
  day: string;
  bill_count: number;
  gross_sales: number;
  cash_collected: number;
  upi_collected: number;
  card_collected: number;
  total_collected: number;
  payout_total: number;
  net_cash_flow: number;
}

export type AppFeatureKey =
  | "dashboard"
  | "billing"
  | "customers"
  | "services"
  | "daybook"
  | "staff"
  | "marketing"
  | "inventory"
  | "reports"
  | "settings";

export interface EmployeeAccessGrant {
  id: string;
  salon_id: string;
  created_by: string;
  employee_name: string;
  target_user_id: string | null;
  access_code: string;
  access_url: string;
  granted_features: AppFeatureKey[];
  is_active: boolean;
  redeemed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SalonMembership {
  salon_id: string;
  role: SalonRole;
  is_active: boolean;
  granted_features?: AppFeatureKey[] | null;
  salons: Salon | null;
}

export interface ServiceCategory {
  id: string;
  salon_id: string;
  name: string;
  sort_order: number;
}

export interface Service {
  id: string;
  salon_id: string;
  category_id: string | null;
  name: string;
  description: string;
  price: number;
  tax_rate: number;
  duration_minutes: number;
  is_combo: boolean;
  combo_service_ids: string[];
  is_active: boolean;
}

export interface CustomerCategory {
  id: string;
  salon_id: string;
  slug: string;
  name: string;
  is_system: boolean;
}

export interface Customer {
  id: string;
  salon_id: string;
  full_name: string;
  phone: string;
  email: string;
  address: string;
  gender?: string;
  date_of_birth: string | null;
  notes: string;
  marketing_consent: boolean;
  opted_out: boolean;
  last_visit_at: string | null;
  total_visits: number;
  total_spent: number;
  created_at: string;
  categories?: CustomerCategory[];
}

export interface Bill {
  id: string;
  salon_id: string;
  customer_id: string | null;
  invoice_number: string;
  subtotal: number;
  discount_type: "fixed" | "percent";
  discount_value: number;
  discount_amount: number;
  tax_amount: number;
  total_amount: number;
  paid_amount: number;
  due_amount: number;
  refunded_amount: number;
  payment_status: "paid" | "partial" | "due" | "refunded" | "partially_refunded";
  status: "completed" | "void";
  notes: string;
  created_at: string;
  customers?: { full_name: string; phone: string } | null;
}

export interface BillItem {
  id: string;
  bill_id: string;
  service_id: string | null;
  product_id: string | null;
  staff_id: string | null;
  item_name: string;
  item_type: "service" | "product" | "combo";
  quantity: number;
  unit_price: number;
  unit_cost: number;
  tax_rate: number;
  tax_amount: number;
  line_total: number;
  returned_quantity: number;
}

export interface ProductCategory {
  id: string;
  salon_id: string;
  name: string;
  color: string;
  created_at: string;
}

export interface Product {
  id: string;
  salon_id: string;
  category_id: string | null;
  name: string;
  description: string;
  sku: string;
  barcode: string;
  unit: string;
  cost_price: number;
  sale_price: number;
  tax_rate: number;
  stock_on_hand: number;
  reorder_level: number;
  image_url: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Supplier {
  id: string;
  salon_id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  tax_number: string;
  notes: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Purchase {
  id: string;
  salon_id: string;
  supplier_id: string | null;
  invoice_number: string;
  subtotal: number;
  tax_amount: number;
  total_amount: number;
  amount_paid: number;
  returned_amount: number;
  payment_status: "paid" | "partial" | "due";
  notes: string;
  created_by: string;
  created_at: string;
}

export interface PurchaseItem {
  id: string;
  purchase_id: string;
  salon_id: string;
  product_id: string;
  product_name: string;
  quantity: number;
  returned_quantity: number;
  unit_cost: number;
  tax_rate: number;
  line_total: number;
  created_at: string;
}

export interface StockMovement {
  id: string;
  salon_id: string;
  product_id: string;
  movement_type: "purchase" | "purchase_return" | "adjustment" | "sale" | "sale_return";
  quantity_change: number;
  unit_cost: number;
  reference_type: string;
  reference_id: string | null;
  reason: string;
  created_by: string | null;
  created_at: string;
}

export interface PaymentRecord {
  id: string;
  bill_id: string;
  method: "cash" | "upi" | "card" | "advance" | "due_settlement";
  amount: number;
  reference_no: string;
  is_advance: boolean;
  paid_at: string;
}

export interface RefundRecord {
  id: string;
  bill_id: string;
  amount: number;
  method: "cash" | "upi" | "card";
  reason: string;
  refunded_at: string;
}

export interface StaffProfile {
  id: string;
  salon_id: string;
  user_id: string;
  designation: string;
  monthly_salary: number;
  commission_percent: number;
  work_start_time: string;
  work_end_time: string;
  weekly_off: string;
  is_active: boolean;
  profiles?: { full_name: string; email: string; phone: string } | null;
}

export interface AttendanceRecord {
  id: string;
  salon_id: string;
  user_id: string;
  attendance_date: string;
  check_in_at: string | null;
  check_in_distance_m: number | null;
  check_out_at: string | null;
  check_out_distance_m: number | null;
  is_late: boolean;
  is_outside_geofence: boolean;
  status: string;
  profiles?: { full_name: string } | null;
}

export interface LeaveRequest {
  id: string;
  salon_id: string;
  user_id: string;
  start_date: string;
  end_date: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  profiles?: { full_name: string } | null;
}

export interface Campaign {
  id: string;
  salon_id: string;
  title: string;
  campaign_type: "promotional" | "birthday" | "festival" | "recall";
  target_scope: "all" | "category" | "individual";
  template_name: string;
  message_body: string;
  poster_url: string;
  status: string;
  total_recipients: number;
  sent_count: number;
  delivered_count: number;
  failed_count: number;
  created_at: string;
}

export interface ReminderSetting {
  id: string;
  salon_id: string;
  service_id: string | null;
  service_keyword: string;
  reminder_days: number;
  template_name: string;
  message_template: string;
  is_active: boolean;
}

export interface RecallReminder {
  id: string;
  salon_id: string;
  customer_id: string;
  service_name: string;
  due_date: string;
  status: "pending" | "sent" | "delivered" | "cancelled" | "failed";
  customers?: { full_name: string; phone: string } | null;
}

export interface SubscriptionPlan {
  id: string;
  code: string;
  name: string;
  monthly_price: number;
  yearly_price: number;
  max_staff: number;
  features: Record<string, boolean>;
}
