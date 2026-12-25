import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";

const LOCK_KEY = "v_erp_device_lock_v3";
const LOCK_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes in background
const COOLDOWN_AFTER_ATTEMPTS = 5;
const COOLDOWN_MS = 30 * 1000; // 30s lockout after 5 wrong tries
const FORCE_SIGNOUT_ATTEMPTS = 10;

export type LockKind = "pattern" | "pin";

interface StoredLock {
  userId: string;
  kind: LockKind;
  salt: string;
  hash: string;
  failedAttempts: number;
  lockedUntil: number | null;
}

// Pure-TS SHA-256 (zero native deps; works identically on Android Hermes, iOS, Web, Node)
function sha256Hex(message: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < message.length; i += 1) {
    let code = message.charCodeAt(i);
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
  }
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while ((bytes.length % 64) !== 56) bytes.push(0);
  const hi = Math.floor(bitLen / 0x100000000);
  const lo = bitLen >>> 0;
  for (let i = 3; i >= 0; i -= 1) bytes.push((hi >>> (i * 8)) & 0xff);
  for (let i = 3; i >= 0; i -= 1) bytes.push((lo >>> (i * 8)) & 0xff);

  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const rrot = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  const w = new Uint32Array(64);
  for (let i = 0; i < bytes.length; i += 64) {
    for (let t = 0; t < 16; t += 1) {
      w[t] = (bytes[i + t * 4]! << 24) | (bytes[i + t * 4 + 1]! << 16) | (bytes[i + t * 4 + 2]! << 8) | bytes[i + t * 4 + 3]!;
    }
    for (let t = 16; t < 64; t += 1) {
      const s0 = rrot(w[t - 15]!, 7) ^ rrot(w[t - 15]!, 18) ^ (w[t - 15]! >>> 3);
      const s1 = rrot(w[t - 2]!, 17) ^ rrot(w[t - 2]!, 19) ^ (w[t - 2]! >>> 10);
      w[t] = (w[t - 16]! + s0 + w[t - 7]! + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let t = 0; t < 64; t += 1) {
      const S1 = rrot(e, 6) ^ rrot(e, 11) ^ rrot(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[t]! + w[t]!) >>> 0;
      const S0 = rrot(a, 2) ^ rrot(a, 13) ^ rrot(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((n) => n.toString(16).padStart(8, "0")).join("");
}

function generateSalt(): string {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let out = "";
  const cryptoObj = globalThis.crypto;
  if (cryptoObj?.getRandomValues) {
    const arr = new Uint8Array(16);
    cryptoObj.getRandomValues(arr);
    for (const v of arr) out += chars[v % chars.length];
    return out;
  }
  for (let i = 0; i < 16; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${out}_${Date.now().toString(36)}`;
}

function deriveLockHash(kind: LockKind, userId: string, salt: string, secret: string): string {
  // Stretched salted SHA-256 (note: server Auth remains the primary security boundary;
  // local device lock is strictly a convenience screen lock).
  let acc = sha256Hex(`${salt}:${kind}:${userId}:${secret}`);
  for (let i = 0; i < 200; i += 1) {
    acc = sha256Hex(`${acc}:${salt}:${i}`);
  }
  return `s256_${acc}`;
}

interface DeviceLockState {
  userId: string | null;
  kind: LockKind;
  salt: string | null;
  lockHash: string | null;
  failedAttempts: number;
  lockedUntil: number | null;
  loaded: boolean;
  isLocked: boolean;
  backgroundedAt: number | null;
  load: () => Promise<void>;
  hasLockFor: (userId: string | null | undefined) => boolean;
  isLockedFor: (userId: string | null | undefined) => boolean;
  getLockoutRemainingSec: () => number;
  shouldForceSignOut: () => boolean;
  setSecret: (userId: string, kind: LockKind, secret: string) => Promise<void>;
  verifySecret: (secret: string) => boolean;
  clearLock: () => Promise<void>;
  lock: () => void;
  unlock: () => void;
  markBackgrounded: () => void;
  checkForegroundResume: (activeUserId: string | null | undefined) => void;
}

export const useDeviceLockStore = create<DeviceLockState>((set, get) => ({
  userId: null,
  kind: "pattern",
  salt: null,
  lockHash: null,
  failedAttempts: 0,
  lockedUntil: null,
  loaded: false,
  isLocked: false,
  backgroundedAt: null,

  load: async () => {
    try {
      const raw = await AsyncStorage.getItem(LOCK_KEY);
      if (!raw) {
        set({
          userId: null,
          kind: "pattern",
          salt: null,
          lockHash: null,
          failedAttempts: 0,
          lockedUntil: null,
          loaded: true,
          isLocked: false,
        });
        return;
      }
      const parsed = JSON.parse(raw) as Partial<StoredLock>;
      if (
        parsed?.userId &&
        parsed?.salt &&
        parsed?.hash &&
        (parsed.kind === "pattern" || parsed.kind === "pin")
      ) {
        set({
          userId: parsed.userId,
          kind: parsed.kind,
          salt: parsed.salt,
          lockHash: parsed.hash,
          failedAttempts: Number(parsed.failedAttempts ?? 0),
          lockedUntil: parsed.lockedUntil ?? null,
          loaded: true,
          isLocked: true,
        });
        return;
      }
      set({
        userId: null,
        kind: "pattern",
        salt: null,
        lockHash: null,
        failedAttempts: 0,
        lockedUntil: null,
        loaded: true,
        isLocked: false,
      });
    } catch {
      set({
        userId: null,
        kind: "pattern",
        salt: null,
        lockHash: null,
        failedAttempts: 0,
        lockedUntil: null,
        loaded: true,
        isLocked: false,
      });
    }
  },

  hasLockFor: (userId) => {
    if (!userId) return false;
    const state = get();
    return Boolean(state.lockHash && state.salt && state.userId === userId);
  },

  isLockedFor: (userId) => {
    if (!userId) return false;
    const state = get();
    return Boolean(state.lockHash && state.salt && state.userId === userId && state.isLocked);
  },

  getLockoutRemainingSec: () => {
    const { lockedUntil } = get();
    if (!lockedUntil) return 0;
    return Math.max(0, Math.ceil((lockedUntil - Date.now()) / 1000));
  },

  shouldForceSignOut: () => get().failedAttempts >= FORCE_SIGNOUT_ATTEMPTS,

  setSecret: async (userId, kind, secret) => {
    const clean =
      kind === "pattern"
        ? secret.trim()
        : secret.replace(/\D/g, "").slice(0, 6);
    if (kind === "pattern" && clean.split("-").filter(Boolean).length < 4) {
      throw new Error("Connect at least 4 dots");
    }
    if (kind === "pin" && clean.length < 4) {
      throw new Error("PIN must be 4 to 6 digits");
    }
    const salt = generateSalt();
    const hash = deriveLockHash(kind, userId, salt, clean);
    const payload: StoredLock = {
      userId,
      kind,
      salt,
      hash,
      failedAttempts: 0,
      lockedUntil: null,
    };
    await AsyncStorage.setItem(LOCK_KEY, JSON.stringify(payload));
    set({
      userId,
      kind,
      salt,
      lockHash: hash,
      failedAttempts: 0,
      lockedUntil: null,
      loaded: true,
      isLocked: false,
      backgroundedAt: null,
    });
  },

  verifySecret: (secret) => {
    const { userId, kind, salt, lockHash, failedAttempts, lockedUntil } = get();
    if (!userId || !salt || !lockHash) return false;
    if (lockedUntil && Date.now() < lockedUntil) return false;

    const clean =
      kind === "pattern"
        ? secret.trim()
        : secret.replace(/\D/g, "").slice(0, 6);
    const match = deriveLockHash(kind, userId, salt, clean) === lockHash;

    if (match) {
      const payload: StoredLock = {
        userId,
        kind,
        salt,
        hash: lockHash,
        failedAttempts: 0,
        lockedUntil: null,
      };
      void AsyncStorage.setItem(LOCK_KEY, JSON.stringify(payload));
      set({ isLocked: false, failedAttempts: 0, lockedUntil: null, backgroundedAt: null });
      return true;
    }

    const nextAttempts = failedAttempts + 1;
    const nextLockedUntil =
      nextAttempts >= COOLDOWN_AFTER_ATTEMPTS && nextAttempts % COOLDOWN_AFTER_ATTEMPTS === 0
        ? Date.now() + COOLDOWN_MS
        : null;
    const payload: StoredLock = {
      userId,
      kind,
      salt,
      hash: lockHash,
      failedAttempts: nextAttempts,
      lockedUntil: nextLockedUntil,
    };
    void AsyncStorage.setItem(LOCK_KEY, JSON.stringify(payload));
    set({ failedAttempts: nextAttempts, lockedUntil: nextLockedUntil });
    return false;
  },

  clearLock: async () => {
    await AsyncStorage.removeItem(LOCK_KEY);
    set({
      userId: null,
      kind: "pattern",
      salt: null,
      lockHash: null,
      failedAttempts: 0,
      lockedUntil: null,
      isLocked: false,
      backgroundedAt: null,
    });
  },

  lock: () => {
    if (get().lockHash && get().userId) {
      set({ isLocked: true });
    }
  },

  unlock: () => set({ isLocked: false, failedAttempts: 0, lockedUntil: null, backgroundedAt: null }),

  markBackgrounded: () => {
    if (get().lockHash && get().userId) {
      set({ backgroundedAt: Date.now() });
    }
  },

  checkForegroundResume: (activeUserId) => {
    const { lockHash, userId, backgroundedAt } = get();
    if (!lockHash || !userId || !backgroundedAt || userId !== activeUserId) return;
    if (Date.now() - backgroundedAt >= LOCK_TIMEOUT_MS) {
      set({ isLocked: true });
    }
    set({ backgroundedAt: null });
  },
}));
