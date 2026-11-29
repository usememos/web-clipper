export type CatalogEntry = { message: string; placeholders?: Record<string, { content: string }> };
export type Catalog = Record<string, CatalogEntry>;

type ExtensionRuntime = { getURL(path: string): string };

/**
 * Reads one language's messages from the copy the browser already ships in `_locales/`.
 * Only a language picked in settings needs this: the browser's own language is served by
 * `i18n.getMessage`. Fetching the packaged file, rather than bundling every catalog, keeps
 * eight unused languages out of each service-worker start, and works in the service worker,
 * where a dynamic `import()` is not allowed.
 */
export async function loadLocaleCatalog(locale: string): Promise<Catalog> {
  const extensionGlobals = globalThis as typeof globalThis & {
    browser?: { runtime?: ExtensionRuntime };
    chrome?: { runtime?: ExtensionRuntime };
  };
  const runtime = extensionGlobals.browser?.runtime ?? extensionGlobals.chrome?.runtime;
  if (!runtime) throw new Error("Locale catalogs are only available inside the extension.");
  const response = await fetch(runtime.getURL(`_locales/${locale}/messages.json`));
  if (!response.ok) throw new Error(`Locale catalog ${locale} could not be read (${response.status}).`);
  return (await response.json()) as Catalog;
}
