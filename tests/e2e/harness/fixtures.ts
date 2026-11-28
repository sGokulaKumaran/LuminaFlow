import {
  test as base,
  expect,
  chromium,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test';
import { resolvePlaywrightBrowserLaunchOptions } from './browser.ts';
import { SseMockServer } from './sse-mock-server.ts';
import {
  TAURI_IPC_MOCK_INIT_SCRIPT,
  type CircuitBreakerSnapshot,
  type LuminaTestBridge,
  type MockFaultInjection,
  type NextAiResponseConfig,
  type NotificationLogEntry,
  type TauriMockSeed,
} from './tauri-ipc-mock.ts';

export class IpcBridgeHelper {
  constructor(private readonly page: Page) {}

  async reset(seed?: Partial<TauriMockSeed>): Promise<void> {
    await this.page.evaluate((s) => {
      const w = window as unknown as { __LUMINA_TEST_BRIDGE__?: LuminaTestBridge };
      if (!w.__LUMINA_TEST_BRIDGE__) {
        throw new Error('__LUMINA_TEST_BRIDGE__ is not available on this page');
      }
      w.__LUMINA_TEST_BRIDGE__.reset(s);
    }, seed);
  }

  async seed(patch: Partial<TauriMockSeed>): Promise<void> {
    await this.page.evaluate((p) => {
      const w = window as unknown as { __LUMINA_TEST_BRIDGE__?: LuminaTestBridge };
      w.__LUMINA_TEST_BRIDGE__!.seed(p);
    }, patch);
  }

  async getState<T = Record<string, unknown>>(): Promise<T> {
    return this.page.evaluate(() => {
      const w = window as unknown as { __LUMINA_TEST_BRIDGE__?: LuminaTestBridge };
      return w.__LUMINA_TEST_BRIDGE__!.getState();
    }) as Promise<T>;
  }

  async setClock(iso: string | null): Promise<string> {
    return this.page.evaluate((val) => {
      const w = window as unknown as { __LUMINA_TEST_BRIDGE__?: LuminaTestBridge };
      return w.__LUMINA_TEST_BRIDGE__!.setClock(val);
    }, iso);
  }

  async getClock(): Promise<string> {
    return this.page.evaluate(() => {
      const w = window as unknown as { __LUMINA_TEST_BRIDGE__?: LuminaTestBridge };
      return w.__LUMINA_TEST_BRIDGE__!.getClock();
    });
  }

  async runSchedulerTick(): Promise<NotificationLogEntry[]> {
    return this.page.evaluate(() => {
      const w = window as unknown as { __LUMINA_TEST_BRIDGE__?: LuminaTestBridge };
      return w.__LUMINA_TEST_BRIDGE__!.runSchedulerTick();
    });
  }

  async getNotificationLog(): Promise<NotificationLogEntry[]> {
    return this.page.evaluate(() => {
      const w = window as unknown as { __LUMINA_TEST_BRIDGE__?: LuminaTestBridge };
      return w.__LUMINA_TEST_BRIDGE__!.getNotificationLog();
    });
  }

  async clearNotificationLog(): Promise<void> {
    await this.page.evaluate(() => {
      const w = window as unknown as { __LUMINA_TEST_BRIDGE__?: LuminaTestBridge };
      w.__LUMINA_TEST_BRIDGE__!.clearNotificationLog();
    });
  }

  async emitTrayQuickAdd(): Promise<void> {
    await this.page.evaluate(async () => {
      const w = window as unknown as { __LUMINA_TEST_BRIDGE__?: LuminaTestBridge };
      await w.__LUMINA_TEST_BRIDGE__!.emitTrayQuickAdd();
    });
  }

  async emitEvent(eventName: string, payload?: unknown): Promise<void> {
    await this.page.evaluate(
      async ({ name, data }) => {
        const w = window as unknown as { __LUMINA_TEST_BRIDGE__?: LuminaTestBridge };
        await w.__LUMINA_TEST_BRIDGE__!.emitEvent(name, data);
      },
      { name: eventName, data: payload },
    );
  }

  async injectFault(target: string, fault: MockFaultInjection): Promise<void> {
    await this.page.evaluate(
      ({ t, f }) => {
        const w = window as unknown as { __LUMINA_TEST_BRIDGE__?: LuminaTestBridge };
        w.__LUMINA_TEST_BRIDGE__!.injectFault(t, f);
      },
      { t: target, f: fault },
    );
  }

  async clearFaults(): Promise<void> {
    await this.page.evaluate(() => {
      const w = window as unknown as { __LUMINA_TEST_BRIDGE__?: LuminaTestBridge };
      w.__LUMINA_TEST_BRIDGE__!.clearFaults();
    });
  }

  async queueToolCall(name: string, args: Record<string, unknown>): Promise<void> {
    await this.page.evaluate(
      ({ n, a }) => {
        const w = window as unknown as { __LUMINA_TEST_BRIDGE__?: LuminaTestBridge };
        w.__LUMINA_TEST_BRIDGE__!.queueToolCall(n, a);
      },
      { n: name, a: args },
    );
  }

  async setNextAiResponse(cfg: NextAiResponseConfig): Promise<void> {
    await this.page.evaluate((c) => {
      const w = window as unknown as { __LUMINA_TEST_BRIDGE__?: LuminaTestBridge };
      w.__LUMINA_TEST_BRIDGE__!.setNextAiResponse(c);
    }, cfg);
  }

  async registerVirtualFile(
    filePath: string,
    bytes: number[] | string,
  ): Promise<void> {
    await this.page.evaluate(
      ({ p, b }) => {
        const w = window as unknown as { __LUMINA_TEST_BRIDGE__?: LuminaTestBridge };
        w.__LUMINA_TEST_BRIDGE__!.registerVirtualFile(p, b);
      },
      { p: filePath, b: bytes },
    );
  }

  async getCircuitBreakerState(provider: string): Promise<CircuitBreakerSnapshot> {
    return this.page.evaluate((p) => {
      const w = window as unknown as { __LUMINA_TEST_BRIDGE__?: LuminaTestBridge };
      return w.__LUMINA_TEST_BRIDGE__!.getCircuitBreakerState(p);
    }, provider);
  }

  async invoke<T = unknown>(
    cmd: string,
    args?: Record<string, unknown>,
  ): Promise<T> {
    return this.page.evaluate(
      async ({ command, payload }) => {
        const w = window as unknown as {
          __TAURI_INTERNALS__?: {
            invoke: (c: string, a?: Record<string, unknown>) => Promise<unknown>;
          };
        };
        if (!w.__TAURI_INTERNALS__) {
          throw new Error('__TAURI_INTERNALS__ is not available on this page');
        }
        return w.__TAURI_INTERNALS__.invoke(command, payload ?? {});
      },
      { command: cmd, payload: args },
    ) as Promise<T>;
  }
}

export class LuminaPageHelper {
  constructor(public readonly page: Page) {}

  async goto(): Promise<void> {
    if (!process.env.LUMINAFLOW_CDP_URL) {
      await this.page.goto('/');
    }
    await this.page.getByTestId('nav-notes').waitFor({ state: 'visible' });
  }

  async navigate(mode: 'notes' | 'todo' | 'chat' | 'settings'): Promise<void> {
    await this.page.getByTestId(`nav-${mode}`).click();
  }

  async toggleTheme(): Promise<void> {
    await this.page.getByTestId('theme-toggle').click();
  }

  async toggleCommandPalette(): Promise<void> {
    await this.page.keyboard.press('Control+KeyK');
  }

  async toggleAiSlideOver(): Promise<void> {
    await this.page.keyboard.press('Control+KeyJ');
  }

  async getLogoState(): Promise<string | null> {
    return this.page.getByTestId('lumina-logo').getAttribute('data-state');
  }
}

export interface LuminaFixtures {
  sseMock: SseMockServer;
  ipcBridge: IpcBridgeHelper;
  lumina: LuminaPageHelper;
}

export const test = base.extend<LuminaFixtures>({
  baseURL: async ({ baseURL }, use) => {
    const resolved =
      process.env.LUMINAFLOW_MOCK_URL ||
      process.env.LUMINAFLOW_BASE_URL ||
      baseURL;
    await use(resolved);
  },

  browser: async ({ headless }, use) => {
    const cdpUrl = process.env.LUMINAFLOW_CDP_URL?.trim();
    if (cdpUrl) {
      const browser = await chromium.connectOverCDP(cdpUrl);
      await use(browser);
      await browser.close();
      return;
    }

    const launchOpts = resolvePlaywrightBrowserLaunchOptions();
    const browser: Browser = await chromium.launch({
      headless,
      ...launchOpts,
    });
    await use(browser);
    await browser.close();
  },

  context: async ({ browser, baseURL }, use) => {
    if (process.env.LUMINAFLOW_CDP_URL?.trim()) {
      const existingContext = browser.contexts()[0];
      if (!existingContext) {
        throw new Error(
          'Connected over CDP, but no existing WebView2 BrowserContext was found.',
        );
      }
      await use(existingContext);
      return;
    }

    const context: BrowserContext = await browser.newContext({
      baseURL,
    });
    await use(context);
    await context.close();
  },

  page: async ({ context }, use) => {
    const isCdp = Boolean(process.env.LUMINAFLOW_CDP_URL?.trim());
    const page: Page = isCdp
      ? context.pages()[0] ?? (await context.newPage())
      : await context.newPage();

    if (!isCdp && process.env.LUMINAFLOW_DISABLE_IPC_MOCK !== '1') {
      await page.addInitScript(TAURI_IPC_MOCK_INIT_SCRIPT);
    }

    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];

    const onPageError = (err: Error) => {
      pageErrors.push(err.message || String(err));
    };
    const onConsole = (msg: { type: () => string; text: () => string }) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    };

    page.on('pageerror', onPageError);
    page.on('console', onConsole);

    await use(page);

    page.off('pageerror', onPageError);
    page.off('console', onConsole);

    if (!isCdp) {
      await page.close();
    }

    expect(
      pageErrors,
      `Uncaught pageerror(s) detected: ${pageErrors.join(' | ')}`,
    ).toEqual([]);
    expect(
      consoleErrors,
      `Console error(s) detected: ${consoleErrors.join(' | ')}`,
    ).toEqual([]);
  },

  sseMock: async ({}, use) => {
    const server = new SseMockServer();
    await server.start();
    try {
      await use(server);
    } finally {
      await server.stop();
    }
  },

  ipcBridge: async ({ page }, use) => {
    await use(new IpcBridgeHelper(page));
  },

  lumina: async ({ page }, use) => {
    await use(new LuminaPageHelper(page));
  },
});

export { expect };
