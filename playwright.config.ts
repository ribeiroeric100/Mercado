import { resolve } from "node:path";
import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:4175";
const testDataPath = resolve("data", "e2e.sqlite");

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 4175 --strictPort",
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      VERDEMAR_DATABASE_PATH: testDataPath,
      VERDEMAR_ADMIN_DATA_DIR: resolve("data", "e2e-admin"),
      VERDEMAR_ADMIN_PIN: "654321",
      VERDEMAR_ADMIN_SESSION_SECRET: "e".repeat(64),
      VERDEMAR_VAPID_KEYS_PATH: resolve("data", "e2e-vapid-keys.json"),
      VERDEMAR_VAPID_SUBJECT: "mailto:e2e@example.com",
    },
  },
});
