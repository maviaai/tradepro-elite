import { isLocale, localeDir, type LocaleId } from "@/lib/i18n";

export type Experience = {
  markets: string[];
  mode: "beginner" | "professional" | "advanced";
  locale: LocaleId;
  timezone: string;
  density: "comfortable" | "compact";
  font: "sm" | "md" | "lg";
  motion: "full" | "off";
  onboarded: boolean;
  tourDone: boolean;
  landing: string;
  lastPath: string;
};

export const EXPERIENCE_DEFAULTS: Experience = {
  markets: [],
  mode: "professional",
  locale: "en",
  timezone: "",
  density: "comfortable",
  font: "md",
  motion: "full",
  onboarded: false,
  tourDone: false,
  landing: "/dashboard",
  lastPath: "",
};

const LANDINGS = new Set(["/", "/dashboard", "/forex", "/gold", "/intel", "/workspace", "/markets"]);

export function landingFor(mode: Experience["mode"], markets: string[]): string {
  if (markets.includes("gold") && mode !== "beginner") return "/gold";
  if (mode === "beginner") return "/intel";
  if (mode === "advanced") return "/trade/XAUUSD";
  return "/dashboard";
}

export function readLocalExperience(): Partial<Experience> {
  if (typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem("tpe-experience");
    return raw ? (JSON.parse(raw) as Partial<Experience>) : {};
  } catch {
    return {};
  }
}

export function applyExperience(prefs: Partial<Experience>) {
  if (typeof document === "undefined") return;
  const locale = prefs.locale && isLocale(prefs.locale) ? prefs.locale : "en";
  document.documentElement.lang = locale;
  document.documentElement.dir = localeDir(locale);
  document.documentElement.dataset.font = prefs.font ?? "md";
  document.documentElement.dataset.density = prefs.density ?? "comfortable";
  document.documentElement.classList.toggle("motion-off", prefs.motion === "off");
  try {
    localStorage.setItem("tpe-experience", JSON.stringify(prefs));
    localStorage.setItem("tpe-locale", locale);
  } catch {
    /* private mode */
  }
  window.dispatchEvent(new Event("tpe-experience"));
}

export function safeLanding(path: string): string | null {
  if (path.startsWith("/trade/")) return path.slice(0, 80);
  return LANDINGS.has(path) ? path : null;
}
