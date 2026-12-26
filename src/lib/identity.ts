export const APP_VERSION = "1.4.0";

export const COUNTRIES = [
  "United States",
  "United Kingdom",
  "United Arab Emirates",
  "Pakistan",
  "India",
  "Saudi Arabia",
  "Canada",
  "Australia",
  "Germany",
  "France",
  "Switzerland",
  "Singapore",
  "Japan",
  "South Africa",
  "Nigeria",
  "Turkey",
  "Other",
] as const;

export function usernameError(value: string): string | null {
  const v = value.trim().toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(v)) return "Use 3–20 letters, numbers, or underscores";
  return null;
}

export function phoneError(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  if (!/^[0-9+().\-\s]{7,20}$/.test(v)) return "Enter a phone number, or leave it blank";
  return null;
}

export function countryError(value: string): string | null {
  const v = value.trim();
  if (v.length < 2 || v.length > 56) return "Choose a country";
  return null;
}
