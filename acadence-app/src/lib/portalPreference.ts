export interface PortalPreference {
institutionId: string | null;
role: string;
savedAt: number;
}

const PREFERENCE_KEY = "acadence.portal.preference.v1";

const MAX_PREFERENCE_AGE_MS = 90 * 24 * 60 * 60 * 1000;

export function savePortalPreference(
preference: PortalPreference,
): void {
try {
localStorage.setItem(
PREFERENCE_KEY,
JSON.stringify({
institutionId: preference.institutionId,
role: preference.role,
savedAt: Date.now(),
} satisfies PortalPreference),
);
} catch {
// Storage may be unavailable; portal access must not depend on it.
}
}

export function getPortalPreference(): PortalPreference | null {
try {
const raw = localStorage.getItem(PREFERENCE_KEY);


if (!raw) return null;

const parsed: unknown = JSON.parse(raw);

if (
  typeof parsed !== "object" ||
  parsed === null ||
  !("role" in parsed) ||
  !("institutionId" in parsed) ||
  !("savedAt" in parsed)
) {
  clearPortalPreference();
  return null;
}

const value = parsed as PortalPreference;

if (
  typeof value.role !== "string" ||
  value.role.length === 0 ||
  !(
    value.institutionId === null ||
    typeof value.institutionId === "string"
  ) ||
  typeof value.savedAt !== "number" ||
  !Number.isFinite(value.savedAt) ||
  value.savedAt > Date.now() ||
  Date.now() - value.savedAt > MAX_PREFERENCE_AGE_MS
) {
  clearPortalPreference();
  return null;
}

return value;


} catch {
clearPortalPreference();
return null;
}
}

export function clearPortalPreference(): void {
try {
localStorage.removeItem(PREFERENCE_KEY);
} catch {
// Ignore storage errors.
}
}
