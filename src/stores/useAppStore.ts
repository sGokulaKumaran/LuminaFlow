import { create } from 'zustand';
import { readSelectedAiTarget } from '../lib/aiManifest';
import {
  aiPrewarmLocal,
  DEFAULT_APP_SETTINGS,
  getSettings,
  resetFallbackSettings,
  updateSettings,
} from '../lib/tauri';
import type {
  AiStatus,
  AppMode,
  AppSettingsDto,
  PartialAppSettings,
  ThemeMode,
} from '../lib/types';

const THEME_STORAGE_KEY = 'luminaflow-theme';

export function resolveEffectiveTheme(theme: ThemeMode): 'dark' | 'light' {
  if (theme === 'dark' || theme === 'light') return theme;
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function'
  ) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }
  return 'dark';
}

export function applyThemeToDom(theme: ThemeMode): void {
  const effective = resolveEffectiveTheme(theme);
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('dark', effective === 'dark');
  }
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage access errors
    }
  }
}

export interface AppStateSnapshot {
  activeMode: AppMode;
  theme: ThemeMode;
  settings: AppSettingsDto;
  hydrated: boolean;
  aiSlideOverOpen: boolean;
  commandPaletteOpen: boolean;
  quickAddOpen: boolean;
  aiStatus: AiStatus;
}

export interface AppStore extends AppStateSnapshot {
  setActiveMode: (mode: AppMode) => void;
  setTheme: (theme: ThemeMode) => Promise<void>;
  toggleTheme: () => Promise<void>;
  hydrateSettings: () => Promise<void>;
  patchSettings: (patch: PartialAppSettings) => Promise<AppSettingsDto>;
  openAiSlideOver: () => void;
  closeAiSlideOver: () => void;
  toggleAiSlideOver: () => void;
  openCommandPalette: () => void;
  closeCommandPalette: () => void;
  toggleCommandPalette: () => void;
  setQuickAddOpen: (open: boolean) => void;
  setAiStatus: (status: AiStatus) => void;
}

export const INITIAL_APP_STATE: AppStateSnapshot = {
  activeMode: 'notes',
  theme: 'system',
  settings: { ...DEFAULT_APP_SETTINGS },
  hydrated: false,
  aiSlideOverOpen: false,
  commandPaletteOpen: false,
  quickAddOpen: false,
  aiStatus: 'idle',
};

export const useAppStore = create<AppStore>((set, get) => ({
  ...INITIAL_APP_STATE,

  setActiveMode: (mode) => set({ activeMode: mode }),

  setTheme: async (theme) => {
    applyThemeToDom(theme);
    set((state) => ({
      theme,
      settings: { ...state.settings, theme },
    }));
    try {
      const saved = await updateSettings({ theme });
      set({ settings: saved, theme: saved.theme });
      applyThemeToDom(saved.theme);
    } catch {
      // Optimistic DOM theme stays applied in browser/test if invoke fails
    }
  },

  toggleTheme: async () => {
    const cur = get().theme;
    const nextTheme: ThemeMode =
      cur === 'system' ? 'dark' : cur === 'dark' ? 'light' : 'system';
    await get().setTheme(nextTheme);
  },

  hydrateSettings: async () => {
    const loaded = await getSettings();
    applyThemeToDom(loaded.theme);
    set({
      settings: loaded,
      theme: loaded.theme,
      hydrated: true,
    });
  },

  patchSettings: async (patch) => {
    const saved = await updateSettings(patch);
    applyThemeToDom(saved.theme);
    set({
      settings: saved,
      theme: saved.theme,
    });
    return saved;
  },

  openAiSlideOver: () => {
    set({ aiSlideOverOpen: true });
    const target = readSelectedAiTarget();
    if (target.provider === 'luminaflow' || target.provider === 'local_custom') {
      void aiPrewarmLocal(
        target.provider,
        target.modelId,
        get().settings.llama_server_port,
      ).catch(() => {});
    }
  },
  closeAiSlideOver: () => set({ aiSlideOverOpen: false }),
  toggleAiSlideOver: () => {
    const nextOpen = !get().aiSlideOverOpen;
    set({ aiSlideOverOpen: nextOpen });
    if (nextOpen) {
      const target = readSelectedAiTarget();
      if (target.provider === 'luminaflow' || target.provider === 'local_custom') {
        void aiPrewarmLocal(
          target.provider,
          target.modelId,
          get().settings.llama_server_port,
        ).catch(() => {});
      }
    }
  },

  openCommandPalette: () => set({ commandPaletteOpen: true }),
  closeCommandPalette: () => set({ commandPaletteOpen: false }),
  toggleCommandPalette: () =>
    set((state) => ({ commandPaletteOpen: !state.commandPaletteOpen })),

  setQuickAddOpen: (open) => set({ quickAddOpen: open }),
  setAiStatus: (status) => set({ aiStatus: status }),
}));

export function resetAppStore(): void {
  resetFallbackSettings();
  useAppStore.setState({
    ...INITIAL_APP_STATE,
    settings: { ...DEFAULT_APP_SETTINGS },
  });
  applyThemeToDom(INITIAL_APP_STATE.theme);
}

// Keep DOM synced live when Windows / OS theme changes and user chose 'system'
if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const onOsThemeChange = () => {
    if (useAppStore.getState().theme === 'system') {
      applyThemeToDom('system');
    }
  };
  if (typeof media.addEventListener === 'function') {
    media.addEventListener('change', onOsThemeChange);
  }
}
