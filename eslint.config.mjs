import fs from "node:fs";
import path from "node:path";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

function hasUseClientDirective(sourceText) {
  let i = 0;
  const len = sourceText.length;
  while (i < len) {
    while (i < len && /\s/.test(sourceText[i])) i += 1;
    if (sourceText.startsWith("//", i)) {
      const nl = sourceText.indexOf("\n", i + 2);
      i = nl === -1 ? len : nl + 1;
      continue;
    }
    if (sourceText.startsWith("/*", i)) {
      const end = sourceText.indexOf("*/", i + 2);
      if (end === -1) return false;
      i = end + 2;
      continue;
    }
    break;
  }
  return /^['"]use client['"]\s*;?(?:\s|$|\/)/.test(sourceText.slice(i, i + 24));
}

function findUseClientAppFiles(rootDir = path.resolve(process.cwd(), "src/app")) {
  const results = [];
  if (!fs.existsSync(rootDir)) return results;

  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
        const sourceText = fs.readFileSync(fullPath, "utf8");
        if (hasUseClientDirective(sourceText)) {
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
        {
          group: [
            "@/lib/commerce/*",
            "!@/lib/commerce/bundle-decision-facts",
            "!@/lib/commerce/course-decision-facts",
            "!@/lib/commerce/payment-presentation",
            "!@/lib/commerce/payment-records",
            "!@/lib/commerce/payment-return",
          ],
          allowTypeImports: true,
          message: "Client modules must not import server-only commerce modules.",
        },
        {
          group: [
            "@/lib/security/*",
            "!@/lib/security/sanitize",
          ],
          allowTypeImports: true,
          message: "Client modules must not import server-only security modules.",
        },
        {
          group: [
            "@/lib/users/*",
            "!@/lib/users/admin-lifecycle-ui",
            "!@/lib/users/profile-policy",
          ],
          allowTypeImports: true,
          message: "Client modules must not import server-only user lifecycle modules.",
        },
        {
          group: ["@/lib/certificates/*"],
          allowTypeImports: true,
          message: "Client modules must not import server-only certificate modules.",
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
    ".vinext/**",
    "dist/**",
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
    // Utility scripts (keep scripts/ci/** linted!)
    "scripts/**",
    "!scripts/ci/**",
    // Local agent tooling and generated review state
    ".claude/**",
    ".impeccable/**",
    ".superpowers/**",
  ]),
]);

export default eslintConfig;
