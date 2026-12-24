import type { PluginOption } from "vite";

const VITE_HELPER = "\0vite/preload-helper.js";

export default function customDynamicImport(): PluginOption {
  return {
    name: "custom-dynamic-import",
    // A copy of Vite's helper for every module with an import(). Shared, it
    // would end up in the content script and be exported from there, and Chrome
    // refuses to run a content script with an `export` in it. It has nothing to
    // do here either: its <link rel="modulepreload"> would go into the page.
    resolveId(id, importer) {
      return id === VITE_HELPER ? `${VITE_HELPER}?${importer}` : null;
    },
    load(id) {
      return id.startsWith(`${VITE_HELPER}?`)
        ? "export const __vitePreload = (load) => load();"
        : null;
    },
    renderDynamicImport() {
      // Wrap as an IIFE expression — not a block — so that when Vite's
      // __vitePreload helper wraps this in `() => <expr>`, the import
      // promise is returned. A block body would discard the promise and
      // cause `loader().catch(...)` to throw `Cannot read properties of
      // undefined (reading 'catch')` at content-script load time.
      return {
        left: "((path) => import(path))(",
        right: ")",
      };
    },
  };
}
