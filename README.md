# Premium Salon OS

*Salon management, made simple.*

Multi-salon SaaS platform built with React Native (Expo Router), TypeScript, NativeWind, TanStack Query, Zustand, and Supabase (PostgreSQL + RLS + Edge Functions).

## Setup

1. Install dependencies: `npm install`
2. Apply all SQL migrations in `supabase/migrations/` (in order `0001` through `0006`) using the Supabase CLI (`supabase db push`) or SQL Editor.
3. Deploy Edge Functions (`supabase/functions/whatsapp-send`, `whatsapp-webhook`, `process-reminders`) and configure secrets (`WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_WEBHOOK_VERIFY_TOKEN`) in Supabase.
4. Copy `.env.example` to `.env` and set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
5. Run checks:
   - `npm run typecheck`
   - `npm test`
6. Start the app: `npm start`
