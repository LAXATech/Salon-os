import "react-native-url-polyfill/auto";
import { createClient } from "@supabase/supabase-js";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export const hasSupabaseConfig = Boolean(url && anonKey);
export const supabase = createClient(
  url || "https://configuration-required.supabase.co",
  anonKey || "configuration-required",
  { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } },
);
