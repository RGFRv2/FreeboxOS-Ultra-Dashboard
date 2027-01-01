import type { LogoHints } from '../utils/logoInference';

// Re-export all API types
export * from './api';

// UI-specific types
export interface NetworkStat {
  time: string;
  download: number;
  upload: number;
}

export type DeviceType =
  | 'phone'
  | 'tablet'
  | 'laptop'
  | 'desktop'
  | 'tv'
  | 'console'
  | 'speaker'
  | 'camera'
  | 'shutter'
  | 'printer'
  | 'vacuum'
  | 'energy'
  | 'light'
  | 'plug'
  | 'thermostat'
  | 'nas'
  | 'network'
  | 'repeater'
  | 'car'
  | 'iot'
  | 'other';

export interface Device {
  id: string;
  name: string;
  type: DeviceType;
  connection: 'ethernet' | 'wifi' | 'unknown';
  rateDown: number | null;  // exact bytes/s (client download), null when the Freebox does not measure it
  rateUp: number | null;    // exact bytes/s (client upload), null when the Freebox does not measure it
  active: boolean;
  mac?: string;
  ip?: string;
  vendor?: string;
  logoHints?: LogoHints;
  isRepeater?: boolean;
  repeaterId?: number;
  parentId?: string;
  switchPort?: number;  // Freebox Ethernet port the device is behind (LanPort.id)
  accessPoint?: {
    type?: 'gateway' | 'repeater';
    mac?: string;
    uid?: string;
    band?: string;
    signal?: number;
    ssid?: string;
  };
}

export interface WifiNetwork {
  id: string;
  ssid: string;
  band: '2.4GHz' | '5GHz' | '6GHz';
  channelWidth: number;
  channel: number;
  active: boolean;
  /** Seconds left in the DFS radar check (5 GHz) before the radio can transmit */
  dfsRemaining?: number;
  connectedDevices: number;
  load: number;
}

export interface VM {
  id: string;
  name: string;
  os: string;
  status: 'running' | 'stopped' | 'starting' | 'stopping';
  vcpus: number;          // Number of virtual CPUs allocated
  cpuUsage: number;       // CPU usage percentage (0-100)
  ramUsage: number;       // RAM usage in GB
  ramTotal: number;       // Total RAM allocated in GB
  diskUsage: number;      // Disk usage in GB
  diskTotal: number;      // Total disk size in GB
}

export interface DownloadTask {
  id: string;
  name: string;
  size: number;
  downloaded: number;
  uploaded: number;
  progress: number;
  downloadSpeed: number;
  uploadSpeed: number;
  seeds?: number;
  peers?: number;
  eta: number;
  status: 'downloading' | 'seeding' | 'paused' | 'queued' | 'error' | 'done';
}

export interface LogEntry {
  id: string;
  timestamp: string;
  message: string;
  type: 'info' | 'warning' | 'error' | 'success';
  icon?: string;
  data?: Record<string, unknown>;
  rawTimestamp?: number;
}

export interface SpeedTestResult {
  download: number;
  upload: number;
  ping: number;
  jitter: number;
  type: string;
  timestamp: string;
}