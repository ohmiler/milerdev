import { bindings, defineConfig, defineWorker } from "cf/config";

const hyperdriveId = process.env.CLOUDFLARE_HYPERDRIVE_ID?.trim();

export default defineConfig({
  worker: defineWorker({
    name: "milerdev",
    entrypoint: "./worker/index.ts",
    compatibilityDate: "2026-12-08",
    compatibilityFlags: ["nodejs_compat"],
    placement: { mode: "smart" },
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      ...(hyperdriveId
        ? { HYPERDRIVE: bindings.hyperdrive({ id: hyperdriveId }) }
        : {}),
    },
  }),
});
