import fs from "node:fs";
import path from "node:path";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

function findUseClientAppFiles(rootDir = path.resolve(process.cwd(), "src/app")) {
  const results = [];
  if (!fs.existsSync(rootDir)) return results;

  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
        const head = fs.readFileSync(fullPath, "utf8").slice(0, 256);
        if (/^\s*(?:\/\*[\s\S]*?\*\/\s*|\/\/[^\n]*\n\s*)*['"]use client['"]\s*;?/.test(head)) {
          results.push(path.relative(process.cwd(), fullPath).replace(/\\/g, "/"));
        }
      }
    }
  };

  walk(rootDir);
  return results;
}

const clientServerBoundaryRules = {
  "no-restricted-imports": [
    "error",
    {
      paths: [
        "@/lib/db",
        "@/lib/auth",
        "@/lib/auditLog",
        "@/lib/commerce/stripe",
        "@/lib/commerce/promptpay-slip-handler",
        "@/lib/bunny/stream",
        "@/lib/bunny/storage",
        "@/lib/notifications/email",
      ].map((name) => ({
        name,
        allowTypeImports: true,
        message:
          "Client modules must not import server-only modules. Pass data in as props or call an API route.",
      })),
      patterns: [
        {
          group: ["@/lib/db/*"],
          allowTypeImports: true,
          message: "Client modules must not import the database layer.",
        },
        {
          group: [
            "@/lib/auth/*",
            "!@/lib/auth/member-access",
            "!@/lib/auth/password-policy",
            "!@/lib/auth/public-error",
            "!@/lib/auth/safe-auth-return",
          ],
          allowTypeImports: true,
          message: "Client modules must not import server-only auth modules.",
        },
        {
          group: [
            "@/lib/bunny/*",
            "!@/lib/bunny/player-adapter",
          ],
          allowTypeImports: true,
          message: "Client modules must not import server-only Bunny modules.",
        },
      ],
    },
  ],
};

const useClientAppFiles = findUseClientAppFiles();

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "@next/next/no-img-element": "off",
    },
  },
  // Import boundaries that keep server-only code out of components and 'use client' app files,
  // and keep lib from depending on the UI layer. Type-only imports are allowed.
  {
    files: ["src/components/**/*.{ts,tsx}", ...useClientAppFiles],
    rules: clientServerBoundaryRules,
  },
  {
    files: ["src/lib/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/app", "@/app/*", "@/components", "@/components/*"],
              allowTypeImports: true,
              message: "src/lib must not depend on pages or components.",
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".cloudflare/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "coverage/**",
    "playwright-report/**",
    "blob-report/**",
    "test-results/**",
    // Generated local artifacts
    "output/**",
    ".playwright-cli/**",
    // Utility scripts
    "scripts/**",
    // Local agent tooling and generated review state
    ".claude/**",
    ".impeccable/**",
    ".superpowers/**",
  ]),
]);

export default eslintConfig;
