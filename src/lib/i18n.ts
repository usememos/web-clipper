import englishMessages from "../../public/_locales/en/messages.json" with { type: "json" };
import { type Catalog, type CatalogEntry, loadLocaleCatalog } from "./locale-catalog";

type EnglishCatalog = typeof englishMessages;
export type MessageKey = keyof EnglishCatalog;
type PluralKey = Extract<MessageKey, `${string}_other`>;
export type PluralMessageKey = PluralKey extends `${infer Base}_other` ? Base : never;
export type MessageSubstitutions = string | number | readonly (string | number)[];
const sourceCatalog = englishMessages as unknown as Record<MessageKey, CatalogEntry>;

/**
 * Every language with a catalog in `public/_locales/`, English first. Listed here rather than
 * read from the bundle, because only English is bundled: the others are fetched when chosen.
 * A test keeps this list equal to the directories.
 */
export const SUPPORTED_LOCALES = Object.freeze(["en", "de", "es", "fr", "ja", "ko", "ru", "zh_CN", "zh_TW"] as const);
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];
export type LocalePreference = "browser" | SupportedLocale;
export const LOCALE_PREFERENCE_KEY = "localePreferenceV1";

const preferredAutonyms: Record<string, string> = {
  browser: "",
  en: "English",
  es: "Español",
  de: "Deutsch",
  fr: "Français",
  ja: "日本語",
  ko: "한국어",
  ru: "Русский",
  zh_CN: "简体中文",
  zh_TW: "繁體中文",
};

function toLocaleTag(locale: string): string {
  return locale.replaceAll("_", "-");
}

function localeAutonym(locale: string): string {
  if (preferredAutonyms[locale]) return preferredAutonyms[locale];
  const tag = toLocaleTag(locale);
  try {
    return new Intl.DisplayNames([tag], { type: "language" }).of(tag) ?? tag;
  } catch {
    return tag;
  }
}

export const LOCALE_AUTONYMS = Object.freeze(
  Object.fromEntries(["browser", ...SUPPORTED_LOCALES].map((locale) => [locale, localeAutonym(locale)])),
) as Readonly<Record<LocalePreference, string>>;

let localePreference: LocalePreference = "browser";
/** Messages for a language picked in settings; null while the browser's own language is used. */
let chosenCatalog: Catalog | null = null;
let activation = 0;

/**
 * Switches the active language. The browser's language and English need nothing loaded and
 * apply at once; any other language applies when its catalog arrives, unless a later switch
 * has replaced it. A catalog that can't be read leaves that language's text in English.
 */
function activateLocale(preference: LocalePreference): Promise<void> | void {
  const current = ++activation;
  const apply = (catalog: Catalog | null) => {
    if (current !== activation) return;
    localePreference = preference;
    chosenCatalog = catalog;
  };
  if (preference === "browser") return apply(null);
  if (preference === "en") return apply(sourceCatalog);
  return loadLocaleCatalog(preference).then(apply, () => apply({}));
}

type ExtensionI18n = {
  getMessage(messageName: string, substitutions?: string | string[]): string;
  getUILanguage(): string;
};

type ExtensionStorage = {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
};

function extensionApis(): {
  i18n?: ExtensionI18n;
  storage?: ExtensionStorage;
} {
  const extensionGlobals = globalThis as typeof globalThis & {
    browser?: { i18n?: ExtensionI18n; storage?: { local?: ExtensionStorage } };
    chrome?: { i18n?: ExtensionI18n; storage?: { local?: ExtensionStorage } };
  };
  return {
    i18n: extensionGlobals.browser?.i18n ?? extensionGlobals.chrome?.i18n,
    storage: extensionGlobals.browser?.storage?.local ?? extensionGlobals.chrome?.storage?.local,
  };
}

function normalizeSubstitutions(substitutions?: MessageSubstitutions): string[] {
  if (substitutions === undefined) return [];
  return (Array.isArray(substitutions) ? substitutions : [substitutions]).map(String);
}

function formatCatalogMessage(entry: CatalogEntry | undefined, substitutions: string[], fallback: string): string {
  if (!entry) return fallback;
  const placeholders = entry.placeholders;
  return entry.message
    .replace(/\$([a-zA-Z0-9_]+)\$/g, (token, name: string) => {
      const placeholder = placeholders?.[name.toLowerCase()];
      if (!placeholder) return token;
      const match = /^\$(\d+)$/.exec(placeholder.content);
      return match ? (substitutions[Number(match[1]) - 1] ?? "") : placeholder.content;
    })
    .replace(/\$\$/g, "$");
}

function fallbackMessage(key: MessageKey, substitutions: string[]): string {
  return formatCatalogMessage(sourceCatalog[key], substitutions, key);
}

function getMessage(key: string, substitutions: string[]): string {
  if (localePreference !== "browser") {
    return formatCatalogMessage(chosenCatalog?.[key], substitutions, "");
  }
  return extensionApis().i18n?.getMessage(key, substitutions) || "";
}

function isLocalePreference(value: unknown): value is LocalePreference {
  return value === "browser" || SUPPORTED_LOCALES.includes(value as SupportedLocale);
}

/** Loads the user's language choice before an extension surface renders. */
export async function initializeLocalePreference(): Promise<LocalePreference> {
  let preference: LocalePreference = "browser";
  try {
    const stored = await extensionApis().storage?.get(LOCALE_PREFERENCE_KEY);
    if (isLocalePreference(stored?.[LOCALE_PREFERENCE_KEY])) preference = stored[LOCALE_PREFERENCE_KEY];
  } catch {
    // Unreadable storage leaves the browser's own language in place.
  }
  await activateLocale(preference);
  return localePreference;
}

/** Applies a language immediately and persists it for other extension surfaces. */
export async function updateLocalePreference(preference: LocalePreference): Promise<void> {
  await extensionApis().storage?.set({ [LOCALE_PREFERENCE_KEY]: preference });
  await activateLocale(preference);
}

/** Applies an already-validated preference received through storage.onChanged. */
export async function applyLocalePreference(value: unknown): Promise<LocalePreference> {
  await activateLocale(isLocalePreference(value) ? value : "browser");
  return localePreference;
}

export function getLocalePreference(): LocalePreference {
  return localePreference;
}

/** Returns a localized WebExtension message with a bundled-English safety fallback. */
export function t(key: MessageKey, substitutions?: MessageSubstitutions): string {
  const normalized = normalizeSubstitutions(substitutions);
  const localized = getMessage(key, normalized);
  if (localized) return localized;
  if (import.meta.env.DEV) console.warn(`[memos-web-clipper] Missing i18n message: ${key}`);
  return fallbackMessage(key, normalized);
}

/** Selects a CLDR plural category, with the catalog's `_other` form as the safe fallback. */
export function tp(baseKey: PluralMessageKey, count: number, substitutions: readonly (string | number)[] = []): string {
  const normalized = [String(count), ...substitutions.map(String)];
  const category = new Intl.PluralRules(getUiLocale()).select(count);
  const categoryKey = `${baseKey}_${category}`;
  const localized = getMessage(categoryKey, normalized) || getMessage(`${baseKey}_other`, normalized);
  if (localized) return localized;
  return fallbackMessage(`${baseKey}_other` as MessageKey, normalized);
}

export function getUiLocale(): string {
  return localePreference === "browser" ? extensionApis().i18n?.getUILanguage() || "en" : toLocaleTag(localePreference);
}

const dateTimeFormatters = new Map<string, Intl.DateTimeFormat>();

/** Formats a date with the active UI locale, including a manually selected locale. */
export function formatDateTime(value: Date | number, options: Intl.DateTimeFormatOptions): string {
  const locale = getUiLocale();
  const cacheKey = `${locale}\0${JSON.stringify(options)}`;
  let formatter = dateTimeFormatters.get(cacheKey);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, options);
    dateTimeFormatters.set(cacheKey, formatter);
  }
  return formatter.format(value);
}

export function getTextDirection(): "ltr" | "rtl" {
  if (localePreference !== "browser") return "ltr";
  return extensionApis().i18n?.getMessage("@@bidi_dir") === "rtl" ? "rtl" : "ltr";
}

/** Applies locale metadata and a localized title before a React view renders. */
export function localizeDocument(titleKey: MessageKey): void {
  document.documentElement.lang = getUiLocale();
  document.documentElement.dir = getTextDirection();
  document.title = t(titleKey);
}
