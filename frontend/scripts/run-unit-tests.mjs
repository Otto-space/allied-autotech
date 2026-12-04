import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("../", import.meta.url));
const vitestRoot = path.dirname(require.resolve("vitest/package.json"));
const vitest = path.join(vitestRoot, "vitest.mjs");

// Unit tests must never inherit the production React runtime from a
// deployment, production build, IDE terminal or Git pre-push hook.
const result = spawnSync(process.execPath, [vitest, "run", ...process.argv.slice(2)], {
  cwd: root,
  env: {
    ...process.env,
    NODE_ENV: "test",
  },
  stdio: "inherit",
  shell: false,
});

if (result.error) {
  console.error("Unable to start unit tests:", result.error.message);
}

process.exitCode = result.status ?? 1;
