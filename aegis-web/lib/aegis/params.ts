import { sha256 } from "@noble/hashes/sha2.js";

/**
 * Official group parameters (spec §11).
 * q = 2^256 − 29237 is the smallest prime below 2^256 for which p = 2q + 1 is also prime,
 * so 2^256 − q < 2^129 and the hash-to-scalar bias is below 2^-127.
 * G = 4 is a quadratic residue mod p, hence generates the order-q subgroup.
 */
export const Q = (1n << 256n) - 29237n;
export const P = 2n * Q + 1n;
export const G = 4n;
export const HASH_LABEL = "AEGIS-v2";
export const GROUP_BYTES = 33; // ⌈257 / 8⌉

export function mod(a: bigint, m: bigint = Q): bigint {
  const r = a % m;
  return r < 0n ? r + m : r;
}

export function modpow(base: bigint, exp: bigint, m: bigint): bigint {
  let result = 1n;
  let b = mod(base, m);
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % m;
    b = (b * b) % m;
    e >>= 1n;
  }
  return result;
}

/** Inverse modulo the prime q (Fermat). */
export function inv(a: bigint): bigint {
  return modpow(a, Q - 2n, Q);
}

function randomBytes(n: number): Uint8Array {
  const out = new Uint8Array(n);
  globalThis.crypto.getRandomValues(out);
  return out;
}

export function bytesToBig(b: Uint8Array): bigint {
  let x = 0n;
  for (const byte of b) x = (x << 8n) | BigInt(byte);
  return x;
}

export function bigToBytes(x: bigint, len: number): Uint8Array {
  const out = new Uint8Array(len);
  let v = x;
  for (let i = len - 1; i >= 0; i--) {
    out[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  return out;
}

/** Uniform element of Z_q (48 random bytes reduced mod q: statistical distance < 2^-128). */
export function randScalar(): bigint {
  return bytesToBig(randomBytes(48)) % Q;
}

export function randId(): bigint {
  return bytesToBig(randomBytes(8));
}

const LABEL_BYTES = new TextEncoder().encode(HASH_LABEL);

/** H(C, ID) = int(SHA-256("AEGIS-v2" ‖ G ‖ Y ‖ C ‖ ID)) mod q   (spec §3.2) */
export function hashChallenge(C: bigint, id: bigint, Y: bigint): bigint {
  const parts = [
    LABEL_BYTES,
    bigToBytes(G, GROUP_BYTES),
    bigToBytes(Y, GROUP_BYTES),
    bigToBytes(C, GROUP_BYTES),
    bigToBytes(id, 8),
  ];
  const total = parts.reduce((s, p) => s + p.length, 0);
  const buf = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    buf.set(p, off);
    off += p.length;
  }
  return bytesToBig(sha256(buf)) % Q;
}
