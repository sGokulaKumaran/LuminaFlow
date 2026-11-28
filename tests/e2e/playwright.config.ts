import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isListOrHelp =
  process.argv.includes('--list') ||
  process.argv.includes('--help') ||
  process.argv.includes('-h');

const cdpUrl = process.env.LUMINAFLOW_CDP_URL?.trim();
const baseUrlOverride = process.env.LUMINAFLOW_BASE_URL?.trim();
const isMockMode = process.env.LUMINAFLOW_MOCK === '1';

const appRoot = process.env.LUMINAFLOW_APP_ROOT?.trim()
  ? path.resolve(process.env.LUMINAFLOW_APP_ROOT.trim())
  : path.resolve(__dirname, '..', '..');

let webServer:
  | {
      command: string;
      url: string;
      reuseExistingServer: boolean;
      timeout: number;
    }
  | undefined;

let resolvedBaseUrl = baseUrlOverride || 'http://127.0.0.1:4173';

if (!isListOrHelp && !cdpUrl && !baseUrlOverride && !isMockMode) {
  const pkgPath = path.join(appRoot, 'package.json');
  const distPath = path.join(appRoot, 'dist');

  if (!fs.existsSync(pkgPath)) {
    throw new Error(
      `LuminaFlow root package.json not found at "${pkgPath}". ` +
        `Build the app first, set LUMINAFLOW_BASE_URL / LUMINAFLOW_CDP_URL, ` +
        `or run explicitly with --mock (LUMINAFLOW_MOCK=1).`,
    );
  }

  if (process.env.LUMINAFLOW_DEV === '1') {
    resolvedBaseUrl = 'http://127.0.0.1:1420';
    webServer = {
      command: `npm --prefix "${appRoot}" run dev -- --host 127.0.0.1 --port 1420 --strictPort`,
      url: resolvedBaseUrl,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    };
  } else {
    if (!fs.existsSync(distPath)) {
      throw new Error(
        `LuminaFlow build output not found at "${distPath}". ` +
          `Run "npm run build" in "${appRoot}", set LUMINAFLOW_BASE_URL / LUMINAFLOW_CDP_URL, ` +
          `or run explicitly with --mock (LUMINAFLOW_MOCK=1).`,
      );
    }
    webServer = {
      command: `npm --prefix "${appRoot}" run preview -- --host 127.0.0.1 --port 4173 --strictPort`,
      url: resolvedBaseUrl,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    };
  }
}

export default defineConfig({
  testDir: './specs',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30_000,
  reporter: [['list']],
  globalSetup:
    !isListOrHelp && isMockMode && !baseUrlOverride && !cdpUrl
      ? './harness/mock-global-setup.ts'
      : undefined,
  use: {
    baseURL: resolvedBaseUrl,
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer,
});
