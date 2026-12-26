import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:5173";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  use: {
    baseURL,
    launchOptions: {
      args:
        process.env.HUD_GPU_STRESS === "1"
          ? [
              "--enable-gpu",
              "--use-angle=swiftshader",
              "--enable-unsafe-swiftshader",
              "--force-gpu-mem-available-mb=64",
            ]
          : undefined,
      executablePath:
        process.env.CHROMIUM_PATH ??
        (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
    },
  },
  webServer: {
    command: "npm run dev",
    url: baseURL,
    reuseExistingServer: false,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
  },
});
