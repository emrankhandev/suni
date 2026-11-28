import { getLibrary, save } from "./state.js";

const ITERATIONS = 210000;
const MAX_FAILURES = 5;
const BASE_COOLDOWN_MS = 30000;
const MAX_COOLDOWN_MS = 300000;

function toBase64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(text) {
  const binary = atob(String(text || ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function subtleAvailable() {
  return typeof crypto !== "undefined" && crypto.subtle && typeof crypto.subtle.importKey === "function";
}

function randomSalt() {
  const salt = new Uint8Array(16);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(salt);
  else for (let i = 0; i < salt.length; i++) salt[i] = Math.floor(Math.random() * 256);
  return salt;
}

async function pbkdf2(password, salt, iterations) {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    keyMaterial,
    256
  );
  return new Uint8Array(bits);
}

// Fallback for non-secure contexts (plain http on a LAN address), where crypto.subtle is absent.
function djb2(password, saltBytes, iterations) {
  let hash = 5381;
  const bytes = new Uint8Array([...saltBytes, ...new TextEncoder().encode(password)]);
  for (let round = 0; round < iterations; round++) {
    for (const byte of bytes) {
      hash = ((hash << 5) + hash + byte + round) >>> 0;
    }
  }
  return new Uint8Array([(hash >>> 24) & 255, (hash >>> 16) & 255, (hash >>> 8) & 255, hash & 255]);
}

async function derive(password, salt, algo, iterations) {
  if (algo === "fallback-djb2") {
    const out = new Uint8Array(32);
    out.set(djb2(password, salt, iterations));
    return out;
  }
  return pbkdf2(password, salt, iterations);
}

export function hasPassword() {
  const auth = getLibrary().auth;
  return Boolean(auth && auth.hash && auth.salt);
}

export async function setPassword(password) {
  if (typeof password !== "string" || password.length < 4) {
    throw new Error("Password must be at least 4 characters.");
  }
  const salt = randomSalt();
  const useSubtle = subtleAvailable();
  const algo = useSubtle ? "pbkdf2-sha256" : "fallback-djb2";
  const iterations = useSubtle ? ITERATIONS : 2000;
  const hash = await derive(password, salt, algo, iterations);
  const lib = getLibrary();
  lib.auth = {
    algo,
    iterations,
    salt: toBase64(salt),
    hash: toBase64(hash),
    failed: 0,
    lockedUntil: 0,
  };
  save({ immediate: true });
  return lib.auth;
}

export function cooldownRemainingMs() {
  const auth = getLibrary().auth;
  if (!auth || !auth.lockedUntil) return 0;
  return Math.max(0, auth.lockedUntil - Date.now());
}

export async function verifyPassword(password) {
  const lib = getLibrary();
  const auth = lib.auth;
  if (!auth) return { ok: false, reason: "No password set." };

  if (auth.lockedUntil && Date.now() < auth.lockedUntil) {
    const seconds = Math.ceil((auth.lockedUntil - Date.now()) / 1000);
    return { ok: false, reason: `Too many tries. Wait ${seconds}s.` };
  }

  let candidate;
  try {
    candidate = await derive(password, fromBase64(auth.salt), auth.algo, auth.iterations || ITERATIONS);
  } catch {
    return { ok: false, reason: "Could not check the password." };
  }

  const expected = fromBase64(auth.hash);
  let matches = expected.length === candidate.length;
  if (matches) {
    let diff = 0;
    for (let i = 0; i < expected.length; i++) diff |= expected[i] ^ candidate[i];
    matches = diff === 0;
  }

  if (matches) {
    auth.failed = 0;
    auth.lockedUntil = 0;
    save();
    return { ok: true };
  }

  auth.failed = (Number(auth.failed) || 0) + 1;
  if (auth.failed >= MAX_FAILURES) {
    const overflow = auth.failed - MAX_FAILURES;
    const wait = Math.min(MAX_COOLDOWN_MS, BASE_COOLDOWN_MS * Math.pow(2, overflow));
    auth.lockedUntil = Date.now() + wait;
  }
  save({ immediate: true });
  const remaining = auth.lockedUntil ? Math.ceil((auth.lockedUntil - Date.now()) / 1000) : 0;
  return {
    ok: false,
    reason: remaining > 0 ? `Wrong password. Wait ${remaining}s before trying again.` : "Wrong password.",
    attemptsLeft: Math.max(0, MAX_FAILURES - auth.failed),
  };
}
