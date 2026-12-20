# Premium Salon OS — Complete Architecture

**Product:** Premium Salon OS

## Application Shape

- **Frontend:** Expo Router (`app/`) with React Native, TypeScript, NativeWind, Zustand (`src/stores/`), TanStack Query, React Hook Form + Zod (`src/lib/validation.ts`).
- **Design System & i18n:** Reusable UI primitives in `src/components/ui/`, Light/Dark theme tokens in `src/theme/`, and English/Tamil (`en` / `ta`) translations in `src/i18n/translations.ts`.
- **Backend:** Supabase PostgreSQL with Row Level Security (RLS), atomic server-side RPCs (`supabase/migrations/`), and Edge Functions (`supabase/functions/`) for WhatsApp Cloud API & scheduled recall reminders.

## Database Migrations

1. `202612180001_phase1_tenant_auth.sql`: `profiles`, `companies`, `company_users`, `salons`, `salon_users`, `platform_admins`, `create_salon()`, `has_salon_access()`, `has_salon_role()`.
2. `202612180002_phase2_catalog_crm.sql`: `roles`, `permissions`, `role_permissions`, `has_salon_permission()`, `service_categories`, `services`, `service_staff`, `customers`, `customer_visits`, `customer_categories`, `customer_category_members`.
3. `202612180003_phase3_billing_payments.sql`: `salon_invoice_sequences`, `bills`, `bill_items`, `payments`, `refunds`, `create_bill()`, `record_bill_payment()`, `create_refund()`, `refresh_customer_metrics_and_categories()`.
4. `202612180004_phase4_whatsapp_recalls.sql`: `campaigns`, `messages`, `reminder_settings`, `reminders`, `schedule_recall_from_bill_item()`, `create_whatsapp_campaign()`.
5. `202612180005_phase5_staff_attendance_reports.sql`: `staff_profiles`, `attendance`, `leave_requests`, `haversine_meters()`, `clock_attendance()`, `get_salon_dashboard()`, `get_sales_report()`.
6. `202612180006_phase6_superadmin_subscriptions.sql`: `subscription_plans`, `subscriptions`, `activity_logs`, `add_salon_member_by_email()`, `assign_salon_subscription()`, `set_salon_status()`, `get_platform_overview()`.

## Folder Map

```text
app/                   Expo Router layouts, tabs, and feature screens
src/components/ui/     Reusable design system components
src/i18n/              English & Tamil localization
src/lib/               Supabase client, billing/GPS math, invoice HTML, Zod schemas
src/providers/         TanStack Query provider
src/stores/            Auth session & app workspace/theme/language state
src/theme/             Light and Dark theme palettes
src/types/             TypeScript database & RPC interfaces
supabase/migrations/   Versioned PostgreSQL schema, RPCs, and RLS policies
supabase/functions/    WhatsApp Cloud API & recall reminder Edge Functions
```
