import React, { useEffect, useState } from 'react';
import { brandDomains, deviceLogoUrl, hasLogoToken, saveDeviceLogo, useDeviceLogo } from '../ui/DeviceLogo';
import { DeviceTypeIcon } from '../ui/DeviceTypeIcon';
import { isLocalLogo, normalizeDomain } from '../../utils/deviceLogo';
import type { Device } from '../../types';

export function LogoEditor({ device, close }: { device: Device; close: () => void }) {
  const saved = useDeviceLogo(device);
  const [mode, setMode] = useState(isLocalLogo(saved) ? 'file' : normalizeDomain(saved) ? 'brand' : saved);
  const [domain, setDomain] = useState(normalizeDomain(saved));
  const [brand, setBrand] = useState(domain);
  const [file, setFile] = useState(isLocalLogo(saved) ? saved : '');
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState('');
  const [failed, setFailed] = useState('');
  const choice = mode === 'file' ? file : mode === 'brand' ? brand : mode;
  const url = deviceLogoUrl(device, choice);
  const custom = mode === 'file' || mode === 'brand';
  const ready = !custom || (url && loaded === url && failed !== url && (mode !== 'brand' || brand === normalizeDomain(domain)));

  useEffect(() => {
    if (mode !== 'brand') return;
    const timer = setTimeout(() => setBrand(normalizeDomain(domain)), 450);
    return () => clearTimeout(timer);
  }, [domain, mode]);

  function readFile(image?: File) {
    if (!image) return;
    setError('');
    setFile('');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(image.type) || image.size > 256 * 1024) {
      setError('Choisissez une image PNG, JPEG ou WebP de 256 Ko maximum.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setFile(String(reader.result));
    reader.onerror = () => setError('Impossible de lire cette image.');
    reader.readAsDataURL(image);
  }

  return (
    <form className="mt-4 space-y-3 text-sm" onSubmit={event => {
      event.preventDefault();
      if (!ready) return;
      try {
        saveDeviceLogo(device, choice);
        close();
      } catch {
        setError('Stockage du navigateur indisponible ou plein. Essayez une image plus petite.');
      }
    }}>
      <div className="flex items-center gap-3">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-gray-700 bg-black/30">
          {url && failed !== url
            ? <img key={url} alt="Aperçu" className="h-10 w-10 object-contain" src={url}
                onLoad={() => setLoaded(url)} onError={() => setFailed(url)} />
            : <DeviceTypeIcon type={device.type} isRepeater={device.isRepeater} size={30} />}
        </div>
        <label className="min-w-0 flex-1 text-gray-400">Logo
          <select className="mt-1 w-full rounded-lg border border-gray-700 bg-[#222] p-2 text-white"
            value={mode} onChange={event => { setMode(event.target.value); setError(''); setFailed(''); }}>
            <option value="auto">Automatique</option>
            <option value="brand" disabled={!hasLogoToken}>Marque (logo.dev)</option>
            <option value="file">Image locale</option>
            <option value="generic">Icône générique</option>
          </select>
        </label>
      </div>
      {!hasLogoToken && <p className="text-xs text-gray-400">Ajoutez une clé publique logo.dev pour choisir une marque.</p>}
      {mode === 'brand' && <label className="block text-gray-300">Domaine de la marque
        <input type="text" list="logo-domains" placeholder="ex. apple.com" autoComplete="off"
          className="mt-1 w-full rounded-lg border border-gray-700 bg-[#222] p-2 text-white"
          value={domain} onChange={event => { setDomain(event.target.value); setError(''); setFailed(''); }} />
        <datalist id="logo-domains">{brandDomains.map(d => <option key={d} value={d} />)}</datalist>
        {domain && !normalizeDomain(domain) && <span className="text-xs text-amber-300">Indiquez un domaine sans chemin ni paramètres.</span>}
      </label>}
      {mode === 'file' && <label className="block text-xs text-gray-400">PNG, JPEG ou WebP · 256 Ko maximum
        <input className="mt-2 block w-full text-sm" type="file" accept="image/png,image/jpeg,image/webp"
          onChange={event => { setFailed(''); readFile(event.target.files?.[0]); }} />
      </label>}
      {custom && url && failed === url && <p role="alert" className="text-red-300">Impossible de charger ce logo.</p>}
      {error && <p role="alert" className="text-red-300">{error}</p>}
      <p className="text-xs text-gray-400">Ce choix est enregistré uniquement dans ce navigateur.</p>
      <div className="flex justify-end gap-4">
        <button type="button" onClick={close}>Annuler</button>
        <button type="submit" disabled={!ready} className="rounded-lg bg-blue-600 px-3 py-2 text-white disabled:opacity-40">Enregistrer</button>
      </div>
    </form>
  );
}
