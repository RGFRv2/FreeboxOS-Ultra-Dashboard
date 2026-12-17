import React, { useEffect, useState } from 'react';
import {
  BundledIconSvg, RemoteIconSvg, brandDomains, deviceLogoChoiceView, hasLogoToken, saveLocalLogo, useLocalLogo,
} from '../ui/DeviceLogo';
import { DeviceTypeIcon } from '../ui/DeviceTypeIcon';
import { IconPicker } from './IconPicker';
import { useLanStore } from '../../stores/lanStore';
import {
  formatIconChoice, isLocalLogo, isSharedLogo, logoKey, normalizeDomain, parseIconChoice, type IconChoice,
} from '../../utils/deviceLogo';
import { MAX_LOCAL_LOGO_BYTES, MAX_SVG_BYTES, isSvgFile, svgToPngDataUrl } from '../../utils/svgToPng';
import type { Device } from '../../types';

function modeOf(value: string) {
  return isLocalLogo(value) ? 'file' : parseIconChoice(value) ? 'search' : normalizeDomain(value) ? 'brand' : value;
}

export function LogoEditor({ device, close }: { device?: Device; close: () => void }) {
  const local = useLocalLogo(device);
  const key = device ? logoKey(device) : 'default';
  const network = useLanStore(state => state.logos?.default ?? 'auto');
  const shared = useLanStore(state => state.logos?.[key] ?? (device ? 'inherit' : 'auto'));
  const saveLogo = useLanStore(state => state.saveLogo);
  const [saving, setSaving] = useState(false);
  // Older versions kept domains in localStorage. Only share them on explicit save.
  const [legacy] = useState(() => {
    try {
      const previous = device && localStorage.getItem(key);
      return isSharedLogo(previous) ? previous : null;
    } catch { return null; }
  });
  const saved = local ?? shared;
  const [mode, setMode] = useState(modeOf(saved));
  const [picked, setPicked] = useState<IconChoice | null>(parseIconChoice(saved));
  const [domain, setDomain] = useState(normalizeDomain(saved));
  const [brand, setBrand] = useState(domain);
  const [file, setFile] = useState(isLocalLogo(saved) ? saved : '');
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState('');
  const [failed, setFailed] = useState('');
  const choice = mode === 'file' ? file : mode === 'brand' ? brand
    : mode === 'search' ? (picked ? formatIconChoice(picked) : '') : mode;
  const view = deviceLogoChoiceView(device, choice === 'inherit' ? network : choice);
  const url = view.kind === 'image' ? view.src : '';
  const domainsId = React.useId();
  const custom = mode === 'file' || mode === 'brand';
  const ready = mode === 'search' ? Boolean(choice) && (view.kind === 'icon' || view.kind === 'remote')
    : !custom || (url && loaded === url && failed !== url && (mode !== 'brand' || brand === normalizeDomain(domain)));

  useEffect(() => {
    if (mode !== 'brand') return;
    const timer = setTimeout(() => setBrand(normalizeDomain(domain)), 450);
    return () => clearTimeout(timer);
  }, [domain, mode]);

  // Only the last file chosen is kept, even if an earlier SVG finishes converting later.
  const fileRequest = React.useRef(0);
  function readFile(image?: File) {
    if (!image) return;
    const request = ++fileRequest.current;
    setError('');
    setFile('');
    if (isSvgFile(image)) {
      if (image.size > MAX_SVG_BYTES) {
        setError('Choisissez un SVG de 512 Ko maximum.');
        return;
      }
      // Converted to PNG here: the SVG is neither stored nor sent.
      svgToPngDataUrl(image)
        .then(png => { if (request === fileRequest.current) setFile(png); })
        .catch(() => { if (request === fileRequest.current) setError('Impossible de convertir ce SVG en image.'); });
      return;
    }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(image.type) || image.size > MAX_LOCAL_LOGO_BYTES) {
      setError('Choisissez une image PNG, JPEG ou WebP de 256 Ko maximum, ou un SVG de 512 Ko maximum.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => { if (request === fileRequest.current) setFile(String(reader.result)); };
    reader.onerror = () => setError('Impossible de lire cette image.');
    reader.readAsDataURL(image);
  }

  return (
    <form className="mt-4 space-y-3 text-sm" onSubmit={async event => {
      event.preventDefault();
      if (!ready || saving) return;
      setSaving(true);
      try {
        if (mode === 'file' && device) {
          saveLocalLogo(device, choice);
        } else {
          await saveLogo(key, choice);
          if ((local || legacy) && device) saveLocalLogo(device, null);
        }
        close();
      } catch (reason) {
        setError(reason instanceof DOMException ? 'Stockage du navigateur indisponible ou plein.'
          : reason instanceof Error ? reason.message : 'Enregistrement impossible.');
      } finally {
        setSaving(false);
      }
    }}>
      <div className="flex items-center gap-3">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-gray-700 bg-black/30">
          {view.kind === 'icon' ? <BundledIconSvg view={view} size={34} label={view.title} />
            : view.kind === 'remote' ? <RemoteIconSvg view={view} size={34} label="Aperçu"
                fallback={<DeviceTypeIcon type={device?.type ?? 'network'} isRepeater={device?.isRepeater} size={30} />} />
            : url && failed !== url
            ? <img key={url} alt="Aperçu" className="h-10 w-10 object-contain" src={url}
                onLoad={() => setLoaded(url)} onError={() => setFailed(url)} />
            : <DeviceTypeIcon type={device?.type ?? 'network'} isRepeater={device?.isRepeater} size={30} />}
        </div>
        <label className="min-w-0 flex-1 text-gray-400">Logo
          <select className="mt-1 w-full rounded-lg border border-gray-700 bg-[#222] p-2 text-white"
            value={mode} onChange={event => { setMode(event.target.value); setError(''); setFailed(''); }}>
            {device && <option value="inherit">Par défaut du réseau</option>}
            <option value="auto">Automatique</option>
            <option value="search">Rechercher une icône</option>
            <option value="brand" disabled={!hasLogoToken}>Marque (logo.dev)</option>
            {device && <option value="file">Image locale</option>}
            <option value="generic">Icône générique</option>
          </select>
        </label>
      </div>
      {legacy && shared === 'inherit' && <button type="button" className="text-blue-300"
        onClick={() => {
          setMode(modeOf(legacy));
          setPicked(parseIconChoice(legacy));
          setDomain(normalizeDomain(legacy));
        }}>Reprendre mon ancien choix local ({legacy === 'generic' ? 'icône générique' : legacy})</button>}
      {!hasLogoToken && mode === 'brand' && <p className="text-xs text-gray-400">Ajoutez une clé publique logo.dev pour choisir une marque sur logo.dev.</p>}
      {mode === 'search' && <IconPicker value={picked} onChange={next => { setPicked(next); setError(''); }} />}
      {mode === 'brand' && <label className="block text-gray-300">Domaine de la marque
        <input type="text" list={domainsId} placeholder="ex. apple.com" autoComplete="off"
          className="mt-1 w-full rounded-lg border border-gray-700 bg-[#222] p-2 text-white"
          value={domain} onChange={event => { setDomain(event.target.value); setError(''); setFailed(''); }} />
        <datalist id={domainsId}>{brandDomains.map(d => <option key={d} value={d} />)}</datalist>
        {domain && !normalizeDomain(domain) && <span className="text-xs text-amber-300">Indiquez un domaine sans chemin ni paramètres.</span>}
      </label>}
      {mode === 'file' && <label className="block text-xs text-gray-400">PNG, JPEG ou WebP · 256 Ko maximum ; SVG · 512 Ko maximum, converti en PNG
        <input className="mt-2 block w-full text-sm" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg"
          onChange={event => { setFailed(''); readFile(event.target.files?.[0]); }} />
      </label>}
      {custom && url && failed === url && <p role="alert" className="text-red-300">Impossible de charger ce logo.</p>}
      {error && <p role="alert" className="text-red-300">{error}</p>}
      <p className="text-xs text-gray-400">
        {mode === 'file' ? 'Image conservée sur ce navigateur uniquement. Le logo partagé reste inchangé.'
          : !device ? mode === 'brand' || mode === 'search'
            ? 'La même icône sera utilisée pour tous les appareils sans logo personnalisé.'
            : 'Ce réglage s’applique à tous les appareils sans logo personnalisé, dans tous les navigateurs.'
          : mode === 'inherit' ? 'Supprime le choix partagé de cet appareil et rétablit le réglage du réseau.'
          : 'Ce choix s’applique à cet appareil dans tous les navigateurs du tableau de bord.'}
      </p>
      {local && device && <button type="button" className="text-blue-300" disabled={saving}
        onClick={() => {
          try { saveLocalLogo(device, null); close(); }
          catch { setError('Impossible de retirer l’image locale.'); }
        }}>Retirer l’image locale et afficher le logo partagé</button>}
      <div className="flex justify-end gap-4">
        <button type="button" onClick={close}>Annuler</button>
        <button type="submit" disabled={!ready || saving} className="rounded-lg bg-blue-600 px-3 py-2 text-white disabled:opacity-40">Enregistrer</button>
      </div>
    </form>
  );
}

export function NetworkLogoSettings() {
  const [editing, setEditing] = useState(false);
  const choice = useLanStore(state => state.logos?.default ?? 'auto');
  const loaded = useLanStore(state => state.logos !== null);
  const picked = parseIconChoice(choice);
  const label = choice === 'auto' ? 'Automatique' : choice === 'generic' ? 'Icône générique'
    : picked ? 'Icône · ' + picked.name : choice;
  return <div className="pb-4 pt-3 text-sm">
    <div className="flex items-center justify-between gap-3">
      <span className="break-all">Par défaut pour tout le réseau · {loaded ? label : 'Chargement…'}</span>
      {!editing && <button disabled={!loaded} className="rounded-lg bg-blue-500/15 px-3 py-2 text-blue-300"
        onClick={() => setEditing(true)}>Modifier</button>}
    </div>
    {editing && <div className="max-w-md"><LogoEditor close={() => setEditing(false)} /></div>}
  </div>;
}
