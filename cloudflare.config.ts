import { bindings, defineConfig, defineWorker } from "cf/config";

const d1DatabaseId =
  process.env.CLOUDFLARE_D1_DATABASE_ID?.trim() || "3f932444-6b5e-4fe4-b7a0-a0a36c96327b";
const kvCacheId =
  process.env.CLOUDFLARE_VINEXT_KV_CACHE_ID?.trim() || "d1d04ac09fe846cc90818fc8096f70fc";

export default defineConfig({
  worker: defineWorker({
    name: "milerdev",
    entrypoint: "./worker/index.ts",
    compatibilityDate: "2026-12-08",
    compatibilityFlags: ["nodejs_compat", "fetch_redirect_error"],
    domains: ["milerdev.com", "www.milerdev.com"],
    workersDev: false,
    previewUrls: false,
    // Run where the visitor connects (Bangkok for most learners). "smart" sent every request to
    // Tokyo, files under public/ and /_next/static/ included, and made each one about 1 s slower.
    // Measure from Thailand before changing this (ADR 0026, Consequences).
    placement: { mode: "off" },
    observability: { enabled: true },
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({ id: d1DatabaseId }),
      VINEXT_KV_CACHE: bindings.kv({ id: kvCacheId }),
      // Turns WebP covers into JPEG for the share pictures (src/lib/sale/share-image.ts). On the free plan 5,000
      // different pictures a month cost nothing, and past that it answers an error instead of charging.
      IMAGES: bindings.images(),
    },
  }),
});
