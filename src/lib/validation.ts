import { z } from "zod";

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address")),
  password: z.string().min(8, "Use at least 8 characters"),
});

export const signupSchema = credentialsSchema
  .extend({
    fullName: z.string().trim().min(2, "Enter your full name"),
    phone: z.string().trim().max(20).optional().default(""),
    confirmPassword: z.string().min(8, "Confirm your password"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const salonSchema = z.object({
  name: z.string().trim().min(2, "Enter a salon name").max(160),
});

export const customerSchema = z.object({
  full_name: z.string().trim().min(2, "Customer name is required").max(160),
  phone: z.string().trim().min(6, "Enter a valid mobile number").max(25),
  email: z.string().trim().email("Invalid email").or(z.literal("")).default(""),
  address: z.string().trim().max(300).default(""),
  gender: z.string().trim().max(40).default(""),
  date_of_birth: z.string().trim().optional(),
  notes: z.string().trim().max(500).default(""),
  marketing_consent: z.boolean().default(false),
});

export const serviceSchema = z.object({
  name: z.string().trim().min(2, "Service name is required").max(160),
  category_id: z.string().nullable().default(null),
  description: z.string().trim().max(300).default(""),
  price: z.coerce.number().min(0, "Price must be 0 or more"),
  tax_rate: z.coerce.number().min(0).max(100).default(18),
  duration_minutes: z.coerce.number().int().min(5, "Minimum 5 minutes").max(600).default(30),
  is_combo: z.boolean().default(false),
});

export const salonSettingsSchema = z.object({
  name: z.string().trim().min(2).max(160),
  phone: z.string().trim().max(25).default(""),
  email: z.string().trim().email("Invalid email").or(z.literal("")).default(""),
  address: z.string().trim().max(300).default(""),
  gst_number: z.string().trim().max(30).default(""),
  upi_id: z.string().trim().max(100).default(""),
  counter_name: z.string().trim().max(80).default(""),
  business_logo_url: z.string().trim().max(500).default(""),
  instagram_url: z.string().trim().max(500).default(""),
  facebook_url: z.string().trim().max(500).default(""),
  youtube_url: z.string().trim().max(500).default(""),
  currency: z.string().trim().min(2).max(6).default("INR"),
  default_tax_rate: z.coerce.number().min(0).max(100).default(18),
  geofence_radius_m: z.coerce.number().int().min(5).max(100).default(50),
  opening_time: z.string().trim().default("09:00"),
  closing_time: z.string().trim().default("21:00"),
});

export const staffInviteSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter staff member's registered email")),
  role: z.enum(["salon_owner", "salon_manager", "salon_staff"]),
  designation: z.string().trim().min(2, "Enter designation").max(80),
  monthly_salary: z.coerce.number().min(0).default(0),
  commission_percent: z.coerce.number().min(0).max(100).default(0),
});
