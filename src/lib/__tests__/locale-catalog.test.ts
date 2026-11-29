import { afterEach, describe, expect, it, vi } from "vitest";
import { applyLocalePreference, t } from "../i18n";
import { loadLocaleCatalog } from "../locale-catalog";

afterEach(async () => {
  await applyLocalePreference("browser");
  vi.unstubAllGlobals();
});

const runtime = { getURL: (path: string) => `chrome-extension://test-id/${path}` };

describe("loadLocaleCatalog", () => {
  it("reads the chosen language from the packaged catalog", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ commonOpenSettings: { message: "Einstellungen öffnen" } })));
    vi.stubGlobal("chrome", { runtime });
    vi.stubGlobal("fetch", fetchMock);

    await expect(loadLocaleCatalog("de")).resolves.toEqual({ commonOpenSettings: { message: "Einstellungen öffnen" } });
    expect(fetchMock).toHaveBeenCalledWith("chrome-extension://test-id/_locales/de/messages.json");
  });

  it("applies a chosen language through the packaged catalog", async () => {
    vi.stubGlobal("chrome", { runtime });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ commonOpenSettings: { message: "Einstellungen öffnen" } }))),
    );

    await applyLocalePreference("de");

    expect(t("commonOpenSettings")).toBe("Einstellungen öffnen");
    // A message the catalog lacks still reads in English.
    expect(t("commonTryAgain")).toBe("Try again");
  });

  it("falls back to English when the catalog cannot be read", async () => {
    vi.stubGlobal("chrome", { runtime });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 404 })),
    );

    await expect(loadLocaleCatalog("de")).rejects.toThrow(/could not be read/);
    await applyLocalePreference("de");
    expect(t("commonOpenSettings")).toBe("Open settings");
  });

  it("refuses to load outside an extension", async () => {
    await expect(loadLocaleCatalog("de")).rejects.toThrow(/only available inside the extension/);
  });
});
