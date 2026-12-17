import { create } from 'zustand';
import { api } from '../api/client';
import { API_ROUTES } from '../utils/constants';
import type { WifiDevicesByBandMap } from '../utils/wifiBands';
import { buildWifiNetworks, type ExtendedBss } from '../utils/wifiNetworks';
import type { WifiConfig, WifiAp } from '../types/api';
import type { WifiNetwork } from '../types';

// WiFi Temporary Disable status (v13.0+)
export interface WifiTempDisableStatus {
  enabled: boolean;
  remaining_time?: number; // Seconds remaining
}

// WiFi Guest Network config (v14.0+)
export interface WifiGuestConfig {
  enabled: boolean;
  ssid?: string;
  key?: string;
}

// WiFi MLO Config (v14.0+ - WiFi 7)
export interface WifiMloConfig {
  enabled: boolean;
}

interface WifiState {
  config: WifiConfig | null;
  networks: WifiNetwork[];
  devicesByBand: WifiDevicesByBandMap;
  totalDevices: number;
  isLoading: boolean;
  error: string | null;

  // v13+ Temporary Disable
  tempDisableStatus: WifiTempDisableStatus | null;

  // v14+ Guest Network
  guestConfig: WifiGuestConfig | null;

  // v14+ MLO (WiFi 7)
  mloConfig: WifiMloConfig | null;

  // Actions
  fetchWifiStatus: () => Promise<void>;
  toggleWifi: (enabled: boolean) => Promise<void>;
  toggleBss: (bssId: string, enabled: boolean) => Promise<void>;

  // v13+ Actions
  fetchTempDisableStatus: () => Promise<void>;
  setTempDisable: (durationSeconds: number) => Promise<boolean>;
  cancelTempDisable: () => Promise<boolean>;

  // v14+ Actions
  fetchGuestConfig: () => Promise<void>;
  updateGuestConfig: (config: Partial<WifiGuestConfig>) => Promise<boolean>;
  fetchMloConfig: () => Promise<void>;
  updateMloConfig: (config: Partial<WifiMloConfig>) => Promise<boolean>;
}

export const useWifiStore = create<WifiState>((set, get) => ({
  config: null,
  networks: [],
  devicesByBand: { '2.4GHz': 0, '5GHz': 0, '6GHz': 0 },
  totalDevices: 0,
  isLoading: false,
  error: null,
  tempDisableStatus: null,
  guestConfig: null,
  mloConfig: null,

  fetchWifiStatus: async () => {
    // Only show loading on first fetch to avoid flickering
    const { networks: existingNetworks } = get();
    if (existingNetworks.length === 0) {
      set({ isLoading: true });
    }

    try {
      const response = await api.get<{
        config: WifiConfig | null;
        aps?: WifiAp[];
        bss: ExtendedBss[];
        wifiDeviceCount?: number;
        devicesByBand?: Record<string, number>;
      }>(API_ROUTES.WIFI_FULL);

      if (response.success && response.result) {
        const { config, aps, bss, wifiDeviceCount, devicesByBand } = response.result;

        const normalizedDevicesByBand: WifiDevicesByBandMap = {
          '2.4GHz': devicesByBand?.['2g4'] || 0,
          '5GHz': devicesByBand?.['5g'] || 0,
          '6GHz': devicesByBand?.['6g'] || 0,
        };

        // Handle case where bss is empty or not an array
        if (!bss || !Array.isArray(bss) || bss.length === 0) {
          set({
            config: config || null,
            networks: [],
            devicesByBand: normalizedDevicesByBand,
            totalDevices: wifiDeviceCount || 0,
            isLoading: false,
          });
          return;
        }

        const networks = buildWifiNetworks(bss, aps, normalizedDevicesByBand);

        // Use wifiDeviceCount from backend (counted from LAN devices)
        const totalDevices = wifiDeviceCount || 0;

        set({
          config,
          networks,
          devicesByBand: normalizedDevicesByBand,
          totalDevices,
          isLoading: false,
        });
      } else {
        set({ isLoading: false, error: response.error?.message });
      }
    } catch {
      set({ isLoading: false, error: 'Failed to fetch WiFi status' });
    }
  },

  toggleWifi: async (enabled: boolean) => {
    try {
      const response = await api.put<WifiConfig>(API_ROUTES.WIFI_CONFIG, { enabled });
      if (response.success && response.result) {
        set({ config: response.result });
      }
    } catch {
      set({ error: 'Failed to toggle WiFi' });
    }
  },

  toggleBss: async (bssId: string, enabled: boolean) => {
    try {
      // The per-network switch only changes the BSS: with Wi-Fi switched off
      // globally (wifi/config.enabled = false) the radios stay stopped and the
      // box still answers OK. Switch Wi-Fi on first, as Freebox OS does.
      if (enabled && get().config?.enabled === false) {
        const globalResponse = await api.put<WifiConfig>(API_ROUTES.WIFI_CONFIG, { enabled: true });
        if (!globalResponse.success) {
          set({ error: globalResponse.error?.message || 'Failed to enable WiFi' });
          return;
        }
        if (globalResponse.result) set({ config: globalResponse.result });
      }
      const response = await api.put(`/api/wifi/bss/${bssId}`, { enabled });
      if (response.success) {
        // Update local state optimistically
        const { networks } = get();
        set({
          networks: networks.map(n =>
            n.id === bssId ? { ...n, active: enabled } : n
          )
        });
        // Refresh full status to get accurate data
        get().fetchWifiStatus();
      } else {
        set({ error: response.error?.message || 'Failed to toggle BSS' });
      }
    } catch {
      set({ error: 'Failed to toggle BSS' });
    }
  },

  // ==================== v13+ Temporary Disable ====================

  fetchTempDisableStatus: async () => {
    try {
      const response = await api.get<WifiTempDisableStatus>(API_ROUTES.WIFI_TEMP_DISABLE);
      if (response.success && response.result) {
        set({ tempDisableStatus: response.result });
      }
    } catch {
      // v13+ feature - may not be available on older models
    }
  },

  setTempDisable: async (durationSeconds: number) => {
    try {
      const response = await api.post<WifiTempDisableStatus>(API_ROUTES.WIFI_TEMP_DISABLE, { duration: durationSeconds });
      if (response.success) {
        set({ tempDisableStatus: { enabled: true, remaining_time: durationSeconds } });
        // Refresh WiFi status
        get().fetchWifiStatus();
        return true;
      }
      set({ error: response.error?.message || 'Échec de la désactivation temporaire' });
      return false;
    } catch {
      set({ error: 'Échec de la désactivation temporaire' });
      return false;
    }
  },

  cancelTempDisable: async () => {
    try {
      const response = await api.delete(API_ROUTES.WIFI_TEMP_DISABLE);
      if (response.success) {
        set({ tempDisableStatus: { enabled: false } });
        // Refresh WiFi status
        get().fetchWifiStatus();
        return true;
      }
      set({ error: response.error?.message || 'Échec de l\'annulation' });
      return false;
    } catch {
      set({ error: 'Échec de l\'annulation' });
      return false;
    }
  },

  // ==================== v14+ Guest Network ====================

  fetchGuestConfig: async () => {
    try {
      const response = await api.get<WifiGuestConfig>(API_ROUTES.WIFI_GUEST_CONFIG);
      if (response.success && response.result) {
        set({ guestConfig: response.result });
      }
    } catch {
      // v14+ feature - may not be available on older models
    }
  },

  updateGuestConfig: async (config: Partial<WifiGuestConfig>) => {
    try {
      const response = await api.put<WifiGuestConfig>(API_ROUTES.WIFI_GUEST_CONFIG, config);
      if (response.success && response.result) {
        set({ guestConfig: response.result });
        return true;
      }
      set({ error: response.error?.message || 'Échec de la mise à jour' });
      return false;
    } catch {
      set({ error: 'Échec de la mise à jour du réseau invité' });
      return false;
    }
  },

  // ==================== v14+ MLO (WiFi 7) ====================

  fetchMloConfig: async () => {
    try {
      const response = await api.get<WifiMloConfig>(API_ROUTES.WIFI_MLO_CONFIG);
      if (response.success && response.result) {
        set({ mloConfig: response.result });
      }
    } catch {
      // v14+ feature - may not be available on older models
    }
  },

  updateMloConfig: async (config: Partial<WifiMloConfig>) => {
    try {
      const response = await api.put<WifiMloConfig>(API_ROUTES.WIFI_MLO_CONFIG, config);
      if (response.success && response.result) {
        set({ mloConfig: response.result });
        return true;
      }
      set({ error: response.error?.message || 'Échec de la mise à jour MLO' });
      return false;
    } catch {
      set({ error: 'Échec de la mise à jour MLO' });
      return false;
    }
  }
}));