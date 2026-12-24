import React, { useEffect, useRef, useState } from 'react';
import { RotateCw, X } from 'lucide-react';
import { useLanStore } from '../../stores/lanStore';
import { normalizeWifiBandLabel } from '../../utils/wifiBands';
import { formatRate, missingRateReason } from '../../utils/deviceRates';
import { wifiSignal } from '../../utils/wifiSignal';
import { LogoEditor } from './LogoEditor';
import { api } from '../../api/client';
import type { Device } from '../../types';

export function repeaterLink(device: Device, showQuality = true) {
  if (!device.active) return 'Hors ligne';
  if (device.connection === 'ethernet') return 'Ethernet';
  if (device.connection !== 'wifi') return 'Liaison inconnue';
  if (!showQuality) return 'Wi-Fi';
  const quality = wifiSignal(device.accessPoint?.signal);
  return quality
    ? <>Wi-Fi · <span title={quality.title} className={quality.color}>{quality.label}</span></>
    : 'Wi-Fi';
}

export function useDeviceModal(devices: Device[]) {
  const [id, openDevice] = useState<string | null>(null);
  const device = devices.find(d => d.id === id);
  useEffect(() => {
    if (!device && id !== null) openDevice(null);
  }, [device, id]);
  const modal = device && <DeviceModal key={device.repeaterId ?? device.id}
    device={device} close={() => openDevice(null)} />;
  return { openDevice, modal };
}

const DeviceModal: React.FC<{ device: Device; close: () => void }> = ({ device, close }) => {
  const mobile = window.matchMedia('(hover: none), (max-width: 767px)').matches;
  const parent = useLanStore(state => state.devices.find(d => d.id === device.parentId)?.name);
  const missingRate = useLanStore(state => missingRateReason(device, state.ports));
  const quality = wifiSignal(device.accessPoint?.signal);
  const band = normalizeWifiBandLabel(device.accessPoint?.band);
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<'idle' | 'confirm' | 'pending' | 'sent'>('idle');
  const [error, setError] = useState('');
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);

  const available = device.active && device.repeaterId != null;
  async function reboot() {
    if (!available || state !== 'confirm') return;
    setState('pending');
    const response = await api.post(`/api/lan/repeaters/${device.repeaterId}/reboot`);
    if (response.success) {
      setState('sent');
    } else {
      setState('idle');
      setError(response.error?.message || 'La Freebox a refusé la demande de redémarrage.');
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="repeater-title" onCancel={close}
      className="m-auto max-h-[90dvh] overflow-y-auto overscroll-contain w-[min(24rem,92vw)] rounded-2xl border border-gray-700 bg-[#151515] p-5 text-gray-200 shadow-xl backdrop:bg-black/70">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-violet-300">{device.isRepeater ? 'Répéteur Freebox' : mobile ? 'Périphérique' : 'Logo du périphérique'}</p>
          <h2 id="repeater-title" className="break-words text-lg font-semibold">{device.name}</h2>
        </div>
        <button aria-label="Fermer" onClick={close} className="p-2 md:p-1 text-gray-400 hover:text-white"><X size={18} /></button>
      </div>
      {mobile && <div className="mt-4 space-y-2 rounded-xl bg-black/30 p-3 text-sm">
        <div className="flex items-center justify-between gap-2">
          <span>{repeaterLink(device, false)} {device.active && device.connection === 'wifi' && band}</span>
          {device.active && device.connection === 'wifi' && (
            quality ? <span className={quality.color}>{quality.label} · {device.accessPoint?.signal} dBm</span>
              : <span className="text-xs text-gray-400">Signal indisponible</span>
          )}
        </div>
        {device.active && <>
          <p className="break-words text-xs text-gray-300">Via {parent || 'Freebox'}</p>
          <div className="flex flex-wrap gap-3 text-xs">
            <span className="text-blue-300">↓ {formatRate(device.rateDown)}</span>
            <span className="text-emerald-300">↑ {formatRate(device.rateUp)}</span>
          </div>
          {missingRate && <p className="text-xs text-gray-400">{missingRate}</p>}
        </>}
      </div>}
      {!mobile && device.isRepeater && <p className="mt-4 text-sm">{repeaterLink(device)}</p>}
      {!mobile && device.isRepeater && device.active && device.connection === 'wifi' && !wifiSignal(device.accessPoint?.signal) &&
        <p className="text-xs text-gray-400">Puissance du signal indisponible</p>}
      <p className="mt-1 text-xs text-gray-400">{[device.ip, device.mac].filter(Boolean).join(' · ')}</p>
      {mobile || device.isRepeater ? (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer py-2 md:py-0 text-violet-300">Modifier le logo</summary>
          <LogoEditor device={device} close={close} />
        </details>
      ) : <LogoEditor device={device} close={close} />}
      {device.isRepeater && <div className="mt-5 border-t border-gray-800 pt-4 text-sm" aria-live="polite">
        {error && <p role="alert" className="mb-3 text-red-300">{error}</p>}
        {state === 'sent' ? <p className="text-emerald-300">La Freebox a accepté la demande de redémarrage.</p>
          : state === 'pending' ? <p>Envoi de la demande…</p>
          : !available ? <p className="text-gray-400">Redémarrage indisponible {device.active ? 'sans identifiant Freebox.' : 'hors ligne.'}</p>
          : state === 'confirm' ? <>
            <p>Redémarrer ce répéteur ? Les appareils qui en dépendent perdront temporairement leur connexion.</p>
            <div className="mt-4 flex justify-end gap-4">
              <button onClick={() => setState('idle')}>Annuler</button>
              <button className="rounded-lg bg-red-700 px-3 py-2 text-white" onClick={reboot}>Confirmer</button>
            </div>
          </> : <button className="flex items-center gap-2 rounded-lg bg-violet-500/15 px-3 py-2 text-violet-200 hover:bg-violet-500/25"
            onClick={() => { setError(''); setState('confirm'); }}>
            <RotateCw size={15} /> Redémarrer ce répéteur
          </button>}
      </div>}
    </dialog>
  );
}
