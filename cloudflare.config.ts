import { bindings, defineConfig, defineWorker } from "cf/config";

const hyperdriveId =
  process.env.CLOUDFLARE_HYPERDRIVE_ID?.trim() || "f4ff1b9548ae48f7b12405f8b087df88";
const kvCacheId =
  process.env.CLOUDFLARE_VINEXT_KV_CACHE_ID?.trim() || "d1d04ac09fe846cc90818fc8096f70fc";

export default defineConfig({
  worker: defineWorker((ctx) => ({
    name: "milerdev",
    entrypoint: "./worker/index.ts",
    compatibilityDate: "2026-12-08",
    compatibilityFlags: ["nodejs_compat"],
    domains: ["milerdev.com", "www.milerdev.com"],
    workersDev: false,
    previewUrls: false,
    placement: { mode: "smart" },
    observability: { enabled: true },
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      HYPERDRIVE: bindings.hyperdrive(
        ctx.mode === "production"
          ? { id: hyperdriveId }
          : {
              id: hyperdriveId,
              dev: {
                connectionString:
                  process.env.DATABASE_URL || "mysql://e2e_test@127.0.0.1:3306/milerdev_e2e",
              },
            },
      ),
      VINEXT_KV_CACHE: bindings.kv({ id: kvCacheId }),
    },
  })),
});
