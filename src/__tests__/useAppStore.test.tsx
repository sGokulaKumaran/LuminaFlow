import { describe, expect, it } from 'vitest';
import {
  DEFAULT_APP_SETTINGS,
  getSettings,
  isTauriRuntime,
  updateSettings,
} from '../lib/tauri';
import { useAppStore } from '../stores/useAppStore';

describe('useAppStore and browser/test fallback settings bridge', () => {
  it('detects non-Tauri test environment and returns default settings', async () => {
    expect(isTauriRuntime()).toBe(false);
    const settings = await getSettings();
    expect(settings).toEqual(DEFAULT_APP_SETTINGS);
  });

  it('merges partial settings updates in fallback mode and hydrates store', async () => {
    await updateSettings({
      theme: 'light',
      enable_local_models: true,
      due_soon_minutes: 30,
    });

    await useAppStore.getState().hydrateSettings();

    const state = useAppStore.getState();
    expect(state.hydrated).toBe(true);
    expect(state.theme).toBe('light');
    expect(state.settings.enable_local_models).toBe(true);
    expect(state.settings.enable_only_local_models).toBe(false);
    expect(state.settings.due_soon_minutes).toBe(30);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('tracks aiStatus transitions cleanly', () => {
    useAppStore.getState().setAiStatus('thinking');
    expect(useAppStore.getState().aiStatus).toBe('thinking');

    useAppStore.getState().setAiStatus('streaming');
    expect(useAppStore.getState().aiStatus).toBe('streaming');

    useAppStore.getState().setAiStatus('idle');
    expect(useAppStore.getState().aiStatus).toBe('idle');
  });
});
