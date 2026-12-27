import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  credentialsSchema,
  customerSchema,
  salonSchema,
  salonSettingsSchema,
  serviceSchema,
  signupSchema,
  staffInviteSchema,
} from "../validation.ts";

describe("Authentication schemas", () => {
  it("normalizes email and enforces 8+ char password", () => {
    const ok = credentialsSchema.parse({ email: "  OWNER@Salon.COM ", password: "password123" });
    assert.equal(ok.email, "owner@salon.com");
    assert.equal(credentialsSchema.safeParse({ email: "bad", password: "password123" }).success, false);
    assert.equal(credentialsSchema.safeParse({ email: "a@b.com", password: "short" }).success, false);
  });

  it("rejects mismatched signup passwords", () => {
    const bad = signupSchema.safeParse({
      fullName: "Priya Sharma",
      email: "priya@salon.com",
      password: "password123",
      confirmPassword: "password999",
    });
    assert.equal(bad.success, false);

    const ok = signupSchema.safeParse({
      fullName: "Priya Sharma",
      email: "priya@salon.com",
      password: "password123",
      confirmPassword: "password123",
    });
    assert.equal(ok.success, true);
  });
});

describe("Domain entity schemas", () => {
  it("validates salon, customer, and service boundary values", () => {
    assert.equal(salonSchema.safeParse({ name: "A" }).success, false);
    assert.equal(salonSchema.safeParse({ name: "Glow Studio" }).success, true);

    assert.equal(customerSchema.safeParse({ full_name: "Anu", phone: "12345" }).success, false);
    assert.equal(customerSchema.safeParse({ full_name: "Anu", phone: "9876543210", email: "" }).success, true);
    assert.equal(customerSchema.safeParse({ full_name: "Anu", phone: "9876543210", email: "not-email" }).success, false);

    assert.equal(serviceSchema.safeParse({ name: "Cut", price: -10 }).success, false);
    assert.equal(serviceSchema.safeParse({ name: "Cut", price: 300, tax_rate: 101 }).success, false);
    assert.equal(serviceSchema.safeParse({ name: "Cut", price: 300, duration_minutes: 4 }).success, false);
    assert.equal(serviceSchema.safeParse({ name: "Cut", price: 300, duration_minutes: 601 }).success, false);
    const svc = serviceSchema.parse({ name: "Cut", price: "350", duration_minutes: "30" });
    assert.equal(svc.price, 350);
    assert.equal(svc.duration_minutes, 30);
  });

  it("validates salon settings geofence and staff invite constraints", () => {
    assert.equal(salonSettingsSchema.safeParse({ name: "Glow", geofence_radius_m: 4 }).success, false);
    assert.equal(salonSettingsSchema.safeParse({ name: "Glow", geofence_radius_m: 101 }).success, false);
    assert.equal(salonSettingsSchema.safeParse({ name: "Glow", geofence_radius_m: 50 }).success, true);

    assert.equal(
      staffInviteSchema.safeParse({ email: "s@b.com", role: "super_admin", designation: "Stylist" }).success,
      false,
    );
    assert.equal(
      staffInviteSchema.safeParse({ email: "s@b.com", role: "salon_staff", designation: "Stylist", commission_percent: 120 }).success,
      false,
    );
    assert.equal(
      staffInviteSchema.safeParse({ email: "  STAFF@Salon.COM ", role: "salon_staff", designation: "Stylist", commission_percent: 15 }).success,
      true,
    );
  });
});
