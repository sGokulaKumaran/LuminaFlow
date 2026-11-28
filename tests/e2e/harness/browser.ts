import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface PlaywrightBrowserLaunchOptions {
  channel?: string;
  executablePath?: string;
  headless?: boolean;
  args?: string[];
}

export interface BrowserResolutionDeps {
  env?: NodeJS.ProcessEnv;
  fsExists?: (filePath: string) => boolean;
  readdir?: (dirPath: string) => string[];
  platform?: NodeJS.Platform;
  homeDir?: string;
}

export interface BrowserResolutionDiagnostics {
  strategy:
    | 'executable_path'
    | 'channel_override'
    | 'playwright_cache'
    | 'system_chrome'
    | 'system_edge'
    | 'fallback';
  options: PlaywrightBrowserLaunchOptions;
  checkedPaths: string[];
  cacheDir: string | null;
}

function getPathModule(platform: NodeJS.Platform) {
  return platform === 'win32' ? path.win32 : path.posix;
}

function safeReaddir(
  dirPath: string,
  fsExists: (filePath: string) => boolean,
  readdir: (dirPath: string) => string[],
): string[] {
  if (!fsExists(dirPath)) {
    return [];
  }
  try {
    return readdir(dirPath);
  } catch {
    return [];
  }
}

export function resolvePlaywrightBrowserLaunchWithDiagnostics(
  deps: BrowserResolutionDeps = {},
): BrowserResolutionDiagnostics {
  const env = deps.env ?? process.env;
  const fsExists = deps.fsExists ?? ((p: string) => fs.existsSync(p));
  const readdir = deps.readdir ?? ((p: string) => fs.readdirSync(p));
  const platform = deps.platform ?? process.platform;
  const homeDir = deps.homeDir ?? os.homedir();
  const pathApi = getPathModule(platform);
  const checkedPaths: string[] = [];

  const executableOverride = env.PLAYWRIGHT_EXECUTABLE_PATH?.trim();
  if (executableOverride) {
    checkedPaths.push(executableOverride);
    return {
      strategy: 'executable_path',
      options: { executablePath: executableOverride },
      checkedPaths,
      cacheDir: null,
    };
  }

  const channelOverride = env.PLAYWRIGHT_CHANNEL?.trim();
  if (channelOverride) {
    const normalized = channelOverride.toLowerCase();
    const options: PlaywrightBrowserLaunchOptions =
      normalized === 'bundled' || normalized === 'chromium'
        ? {}
        : { channel: channelOverride };
    return {
      strategy: 'channel_override',
      options,
      checkedPaths,
      cacheDir: null,
    };
  }

  const cacheDir =
    env.PLAYWRIGHT_BROWSERS_PATH?.trim() ||
    (platform === 'win32'
      ? env.LOCALAPPDATA
        ? pathApi.join(env.LOCALAPPDATA, 'ms-playwright')
        : ''
      : pathApi.join(env.HOME || homeDir, '.cache', 'ms-playwright'));

  if (cacheDir) {
    checkedPaths.push(cacheDir);
    const entries = safeReaddir(cacheDir, fsExists, readdir);
    const hasChromium = entries.some(
      (entry) =>
        entry.startsWith('chromium-') ||
        entry.startsWith('chromium_headless_shell-'),
    );
    if (hasChromium) {
      return {
        strategy: 'playwright_cache',
        options: {},
        checkedPaths,
        cacheDir,
      };
    }
  }

  const chromeCandidates =
    platform === 'win32'
      ? [
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
          ...(env.LOCALAPPDATA
            ? [
                pathApi.join(
                  env.LOCALAPPDATA,
                  'Google',
                  'Chrome',
                  'Application',
                  'chrome.exe',
                ),
              ]
            : []),
        ]
      : platform === 'darwin'
        ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
        : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];

  for (const candidate of chromeCandidates) {
    checkedPaths.push(candidate);
    if (fsExists(candidate)) {
      return {
        strategy: 'system_chrome',
        options:
          platform === 'win32' || platform === 'darwin'
            ? { channel: 'chrome' }
            : { executablePath: candidate },
        checkedPaths,
        cacheDir: cacheDir || null,
      };
    }
  }

  const edgeCandidates =
    platform === 'win32'
      ? [
          'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
          'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
          ...(env.LOCALAPPDATA
            ? [
                pathApi.join(
                  env.LOCALAPPDATA,
                  'Microsoft',
                  'Edge',
                  'Application',
                  'msedge.exe',
                ),
              ]
            : []),
        ]
      : platform === 'darwin'
        ? ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']
        : ['/usr/bin/microsoft-edge'];

  for (const candidate of edgeCandidates) {
    checkedPaths.push(candidate);
    if (fsExists(candidate)) {
      return {
        strategy: 'system_edge',
        options:
          platform === 'win32' || platform === 'darwin'
            ? { channel: 'msedge' }
            : { executablePath: candidate },
        checkedPaths,
        cacheDir: cacheDir || null,
      };
    }
  }

  return {
    strategy: 'fallback',
    options: {},
    checkedPaths,
    cacheDir: cacheDir || null,
  };
}

export function resolvePlaywrightBrowserLaunchOptions(
  deps: BrowserResolutionDeps = {},
): PlaywrightBrowserLaunchOptions {
  return resolvePlaywrightBrowserLaunchWithDiagnostics(deps).options;
}

export function formatBrowserDiagnosticMessage(
  deps: BrowserResolutionDeps = {},
): string {
  const diag = resolvePlaywrightBrowserLaunchWithDiagnostics(deps);
  return [
    `Browser resolution strategy: ${diag.strategy}`,
    `Resolved launch options: ${JSON.stringify(diag.options)}`,
    `Playwright cache dir: ${diag.cacheDir ?? '(none)'}`,
    `Checked paths:\n  - ${diag.checkedPaths.join('\n  - ') || '(none)'}`,
  ].join('\n');
}
