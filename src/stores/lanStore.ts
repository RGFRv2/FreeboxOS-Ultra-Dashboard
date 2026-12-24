import { create } from 'zustand';
import { api } from '../api/client';
import { API_ROUTES } from '../utils/constants';
import { classifyDeviceType } from '../utils/deviceTypes';
import { logoHints } from '../utils/logoInference';
import { isSharedLogo, type LogoPreferences } from '../utils/deviceLogo';
import type { ApiResponse, LanHost, LanPort } from '../types/api';
import type { Device } from '../types';

interface LanState {
  devices: Device[];
  ports: LanPort[];
  logos: LogoPreferences | null;
  saveLogo: (key: string, choice: string) => Promise<void>;
  isLoading: boolean;
  isRefreshing: boolean;
  lastUpdated: number | null;
  error: string | null;

  // Actions
  fetchDevices: () => Promise<void>;
  wakeOnLan: (mac: string, interfaceName?: string) => Promise<boolean>;
}

let inFlightFetch: Promise<void> | null = null;

export const useLanStore = create<LanState>((set, get) => ({
  devices: [],
  ports: [],
  logos: null,
  saveLogo: async (key, choice) => {
    if (!isSharedLogo(choice) && choice !== 'inherit') throw new Error('Logo invalide.');
    const response = await api.put<LogoPreferences>('/api/lan/logos', { key, choice });
    if (!response.success || !response.result) {
      throw new Error(response.error?.message || 'Échec de l’enregistrement du logo.');
    }
    set({ logos: response.result });
  },
  isLoading: false,
  isRefreshing: false,
  lastUpdated: null,
  error: null,

  fetchDevices: async () => {
    if (inFlightFetch) {
      return inFlightFetch;
    }

    const run = async () => {
      // Only show loading on first fetch (when devices array is empty)
      const { devices: existingDevices } = get();
      set({
        isRefreshing: true,
        ...(existingDevices.length === 0 ? { isLoading: true } : {}),
      });

      try {
        const previousLogos = get().logos;
        const response: ApiResponse<LanHost[]> & { logos?: LogoPreferences; ports?: LanPort[] } =
          await api.get<LanHost[]>(API_ROUTES.LAN_DEVICES);

        if (response.success && response.result) {
          const devices: Device[] = response.result.map((host) => {
            // Get IPv4 address
            const ipv4 = host.l3connectivities?.find(
              (c) => c.af === 'ipv4' && c.active
            );

            const mac = host.l2ident?.id;

            const link = host.access_point?.connectivity_type;
            const connectionType = link === 'wifi' ? 'wifi'
              : host.is_repeater && link !== 'ethernet' ? 'unknown' : 'ethernet';

            const isActive = Boolean(host.active && host.reachable);

            const apType = host.access_point?.type;
            const normalizedApType: 'gateway' | 'repeater' | undefined =
              apType === 'gateway' || apType === 'repeater' ? apType : undefined;

            const accessPoint = host.access_point
              ? {
                  type: normalizedApType,
                  mac: host.access_point.mac,
                  uid: host.access_point.uid,
                  band: host.access_point.wifi_information?.band,
                  signal: host.access_point.wifi_information?.signal,
                  ssid: host.access_point.wifi_information?.ssid,
                }
              : undefined;

            const isRepeater = Boolean(host.is_repeater);
            const hostTypeLower = (host.host_type || '').toLowerCase();
            const fallbackTypeName = isRepeater
              ? 'Répéteur Wi-Fi Freebox'
              : hostTypeLower === 'freebox_player'
                ? 'Freebox Player'
                : hostTypeLower === 'freeplug'
                  ? 'Freeplug'
                  : undefined;
            const name =
              host.primary_name?.trim() ||
              host.default_name?.trim() ||
              fallbackTypeName ||
              host.vendor_name?.trim() ||
              'Unknown Device';

            return {
              id: host.id,
              name,
              type: classifyDeviceType({
                hostType: host.host_type,
                name: host.primary_name || host.default_name,
                vendor: host.vendor_name,
                isRepeater,
              }),
              connection: connectionType,
              // No fallback to access_point: for an Ethernet device, it counts the whole box port
              rateDown: host.rate_down ?? null,
              rateUp: host.rate_up ?? null,
              active: isActive,
              mac,
              ip: ipv4?.addr,
              vendor: host.vendor_name,
              logoHints: logoHints(host),
              isRepeater,
              repeaterId: host.repeater_id,
              parentId: host.parent_id,
              switchPort: host.switch_port,
              accessPoint
            };
          });

          // Sort: active devices first, then by name
          devices.sort((a, b) => {
            if (a.active !== b.active) return a.active ? -1 : 1;
            return a.name.localeCompare(b.name);
          });

          set({
            devices,
            ports: response.ports ?? [],
            // A save may have completed while this request was in flight.
            ...(previousLogos === get().logos && response.logos ? { logos: response.logos } : {}),
            isLoading: false,
            isRefreshing: false,
            lastUpdated: Date.now(),
            error: null
          });
        } else {
          set({
            isLoading: false,
            isRefreshing: false,
            error: response.error?.message ?? null
          });
        }
      } catch {
        set({
          isLoading: false,
          isRefreshing: false,
          error: 'Failed to fetch devices'
        });
      }
    };

    inFlightFetch = run().finally(() => {
      inFlightFetch = null;
    });

    return inFlightFetch;
  },

  wakeOnLan: async (mac: string, interfaceName = 'pub') => {
    try {
      const response = await api.post(API_ROUTES.LAN_WOL, {
        interface: interfaceName,
        mac
      });
      return response.success;
    } catch {
      set({ error: 'Wake on LAN failed' });
      return false;
    }
  }
}));