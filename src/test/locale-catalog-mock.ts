import type { Catalog } from "@/lib/locale-catalog";

// Tests have no packaged `_locales/` to fetch, so they read the same files from source.
const modules = import.meta.glob("../../public/_locales/*/messages.json", { eager: true, import: "default" }) as Record<string, Catalog>;

export async function loadLocaleCatalog(locale: string): Promise<Catalog> {
  const catalog = modules[`../../public/_locales/${locale}/messages.json`];
  if (!catalog) throw new Error(`Unknown locale ${locale}`);
  return catalog;
}
