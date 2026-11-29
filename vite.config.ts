import { resolve } from "node:path";
import { crx } from "@crxjs/vite-plugin";
import tailwind from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";
import manifest from "./manifest.config";

const CONTENT_SCRIPT_SOURCE = "src/content.ts";
const CONTENT_SCRIPT_FILE = "src/content.js";

/**
 * crxjs lists every script imported with `?script` as a web-accessible resource, because its
 * default loader format fetches the real module by URL. The context-menu script is instead built
 * as one self-contained file (`?script&iife`) that the background injects by path, so nothing
 * fetches it, and a web-accessible file would let any page detect the extension. This drops that
 * entry, plus the unused module build crxjs emits alongside the self-contained one. Anything
 * else asking to be web-accessible fails the build instead of shipping unnoticed.
 */
function sealContentScript(): Plugin {
  return {
    name: "clipper:seal-content-script",
    apply: "build",
    enforce: "post",
    generateBundle: {
      order: "post",
      handler(_options, bundle) {
        const emitted = bundle["manifest.json"];
        if (emitted?.type !== "asset") return this.error("manifest.json was not emitted before the content script was sealed.");
        if (!bundle[CONTENT_SCRIPT_FILE]) return this.error(`${CONTENT_SCRIPT_FILE} was not built as a self-contained script.`);

        const built = JSON.parse(String(emitted.source)) as { web_accessible_resources?: { resources: string[] }[] };
        const exposed = (built.web_accessible_resources ?? []).flatMap((entry) => entry.resources);
        const unexpected = exposed.filter((resource) => resource !== CONTENT_SCRIPT_FILE);
        if (unexpected.length) return this.error(`Unexpected web-accessible resources: ${unexpected.join(", ")}`);
        delete built.web_accessible_resources;
        emitted.source = JSON.stringify(built, null, 2);

        // Keep only chunks an extension page or the service worker can still reach.
        const chunks = Object.values(bundle).filter((file) => file.type === "chunk");
        const reachable = new Set<string>();
        const visit = (fileName: string) => {
          const chunk = bundle[fileName];
          if (chunk?.type !== "chunk" || reachable.has(fileName)) return;
          reachable.add(fileName);
          for (const next of [...chunk.imports, ...chunk.dynamicImports]) visit(next);
        };
        for (const chunk of chunks) {
          if (chunk.isEntry && !chunk.facadeModuleId?.split("?")[0]?.endsWith(CONTENT_SCRIPT_SOURCE)) visit(chunk.fileName);
        }
        for (const chunk of chunks) {
          if (!reachable.has(chunk.fileName) && chunk.fileName !== CONTENT_SCRIPT_FILE) delete bundle[chunk.fileName];
        }
      },
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const required = ["VITE_CLERK_OAUTH_CLIENT_ID", "VITE_CLERK_OAUTH_ISSUER", "VITE_WEB_APP_URL"] as const;
  const missing = required.filter((name) => !env[name]?.trim());
  if (missing.length) throw new Error(`Missing required extension environment: ${missing.join(", ")}`);

  return {
    plugins: [react(), tailwind(), crx({ manifest }), sealContentScript()],
    resolve: { alias: { "@": resolve(__dirname, "src") } },
  };
});
