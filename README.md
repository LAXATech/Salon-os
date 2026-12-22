# Premium Salon OS

*Salon management, made simple.*

Multi-salon SaaS platform built with React Native (Expo Router), TypeScript, NativeWind, TanStack Query, Zustand, and Supabase (PostgreSQL + RLS + Edge Functions).

## Retail inventory and POS

The salon workflows also support retail products: barcode/SKU checkout and camera scanning, stock tracking and low-stock alerts, supplier purchases and returns, product sales returns, UPI payment QR codes, and inventory reports with CSV export. Local-only mode can export and restore a versioned JSON backup from Settings; restoring replaces local data on that device and does not change cloud salon data.

## Setup

1. Install dependencies: `npm install`
2. Apply every SQL migration in `supabase/migrations/` in filename order using the Supabase CLI (`supabase db push`) or SQL Editor. Retail inventory requires `202612200001_retail_inventory.sql`, `202612200002_employee_inventory_feature.sql`, and `202612200003_retail_billing_returns.sql`, after the existing salon, billing, and employee-access migrations.
3. Deploy Edge Functions (`supabase/functions/whatsapp-send`, `whatsapp-webhook`, `process-reminders`) and configure secrets (`WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_WEBHOOK_VERIFY_TOKEN`) in Supabase.
4. Copy `.env.example` to `.env` and set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
5. Run checks:
   - `npm run typecheck`
   - `npm test`
6. Start the app: `npm start`
