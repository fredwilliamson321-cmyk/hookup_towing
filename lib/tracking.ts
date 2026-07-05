import { randomBytes } from "crypto";

export function normalizePhone(value: unknown) {
  const raw = String(value ?? "").trim();
  let digits = raw.replace(/\D/g, "");

  if (digits.startsWith("00")) digits = digits.slice(2);

  // Ghana-first normalization. The platform currently operates in Ghana, and
  // request recovery depends on matching numbers entered as 024..., +23324..., or 233024...
  if (digits.startsWith("2330")) return `233${digits.slice(4)}`;
  if (digits.startsWith("0") && digits.length >= 10) return `233${digits.slice(1)}`;
  if (!digits.startsWith("233") && digits.length === 9) return `233${digits}`;

  return digits;
}

export function generateTrackingCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(5);
  let code = "HT-";
  for (let i = 0; i < 6; i += 1) code += alphabet[bytes[i % bytes.length] % alphabet.length];
  return code;
}

export function generateTrackingToken() {
  return `trk_${randomBytes(24).toString("base64url")}`;
}

export function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
