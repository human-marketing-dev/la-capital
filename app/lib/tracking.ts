/* Central measurement helper. Every dataLayer push goes through `pushEvent` so
   the persisted URL attribution (gclid / fbclid / utm_*) is attached to every
   event — even when the user lands on one landing and converts on another.
   Uses client-only APIs (sessionStorage, crypto.subtle, window); call it from
   client components / event handlers. `window.dataLayer` is typed in global.d.ts. */

import { useSyncExternalStore } from "react";

const STORAGE_PREFIX = "lc_track_";

export const PERSIST_KEYS = [
  "gclid",
  "fbclid",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "utm_id",
  "utm_source_platform",
] as const;
export type PersistKey = (typeof PERSIST_KEYS)[number];

// Subscribers to attribution changes, so `usePersistedAttribution` re-renders
// when TrackingInit captures params after the initial paint.
const listeners = new Set<() => void>();

type Attribution = Partial<Record<PersistKey, string>>;
let currentAttribution: Attribution | undefined;

/** A tagged visit starts a new attribution set. Untagged navigation keeps it. */
export function captureParams(search: URLSearchParams): void {
  if (typeof window === "undefined") return;
  const incoming: Attribution = {};
  for (const key of PERSIST_KEYS) {
    const value = search.get(key)?.trim();
    if (value) incoming[key] = value;
  }
  if (!Object.keys(incoming).length) return;
  currentAttribution = incoming;
  try {
    for (const key of PERSIST_KEYS) {
      const value = incoming[key];
      if (value) window.sessionStorage.setItem(STORAGE_PREFIX + key, value);
      else window.sessionStorage.removeItem(STORAGE_PREFIX + key);
    }
  } catch {
    // The current document still has the attribution when storage is blocked.
  }
  listeners.forEach((listener) => listener());
}

export function getPersisted(): Attribution {
  if (typeof window === "undefined") return {};
  if (currentAttribution) return currentAttribution;
  const stored: Attribution = {};
  try {
    for (const key of PERSIST_KEYS) {
      const value = window.sessionStorage.getItem(STORAGE_PREFIX + key);
      if (value) stored[key] = value;
    }
  } catch {
    // No storage in this browsing context.
  }
  return stored;
}

/* useSyncExternalStore wiring so forms can read persisted attribution into
   hidden fields without a hydration mismatch (server + first paint render empty,
   then React reconciles to the client value) and without setState-in-effect. */
const subscribe = (onChange: () => void) => {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
};
const getAttributionSnapshot = () => JSON.stringify(getPersisted());
const getAttributionServerSnapshot = () => "{}";

/** Persisted attribution params as a reactive value for form hidden fields. */
export function usePersistedAttribution(): Partial<Record<PersistKey, string>> {
  const snapshot = useSyncExternalStore(
    subscribe,
    getAttributionSnapshot,
    getAttributionServerSnapshot,
  );
  return JSON.parse(snapshot) as Partial<Record<PersistKey, string>>;
}

/** Push an event to the dataLayer with persisted attribution auto-injected. */
export function pushEvent(
  event: string,
  payload: Record<string, unknown> = {},
): void {
  if (typeof window === "undefined") return;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ event, ...getPersisted(), ...payload });
}

/** SHA-256 hex digest (client-side) for User-Provided Data hashing. */
async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function normalizeEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  const match = /^([^@\s]+)@([^@\s]+)$/.exec(normalized);
  if (!match) return "";
  const [, local, domain] = match;
  return domain === "gmail.com" || domain === "googlemail.com"
    ? local.replace(/\./g, "") + "@" + domain
    : normalized;
}

function normalizePhoneMX(phone: string): string {
  const raw = phone.trim().replace(/[\s().-]/g, "");
  if (!raw) return "";
  const international = raw.startsWith("00") ? "+" + raw.slice(2) : raw;
  if (/^\d{10}$/.test(international)) return "+52" + international;
  if (!international.startsWith("+") && !/^\d{11,15}$/.test(international)) return "";
  const number = international.startsWith("+") ? international : "+" + international;
  return /^\+[1-9]\d{7,14}$/.test(number) ? number : "";
}

/** Emit once the form provider confirms delivery. Only Ads maps lead_user_data. */
export async function pushLead(
  email: string,
  phone: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const normalizedEmail = normalizeEmail(email);
  const normalizedPhone = normalizePhoneMX(phone);
  const userData: Record<string, string> = {};
  try {
    if (normalizedEmail) userData.sha256_email_address = await sha256(normalizedEmail);
    if (normalizedPhone) userData.sha256_phone_number = await sha256(normalizedPhone);
  } catch {
    // A hashing failure must not suppress a confirmed conversion.
  }

  // Overwrite every mapped key on each conversion. GTM otherwise retains
  // the previous event's missing UTM or identifier in the same document.
  const attribution = getPersisted();
  const campaign = Object.fromEntries(PERSIST_KEYS.map((key) => [key, attribution[key]]));
  pushEvent("generate_lead", {
    ...payload,
    ...campaign,
    sha256_email_address: userData.sha256_email_address,
    sha256_phone_number: userData.sha256_phone_number,
    lead_user_data: Object.keys(userData).length ? userData : undefined,
  });
}
