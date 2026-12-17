import React, { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { THEME_ICON_COLOR, iconBrandHex, iconColor } from '../../utils/brandLogo';
import { normalizeHexColor, type IconChoice, type IconColor } from '../../utils/deviceLogo';
import type { IconData } from '../../utils/iconSvg';
import { loadIcon, rememberIcon, type LoadedIcon } from '../../utils/remoteIcons';
import { IconNodesSvg } from '../ui/DeviceLogo';

const MIN_QUERY = 2;
const DEBOUNCE_MS = 250;
const RESULTS = 60;

type ColorMode = 'brand' | 'theme' | 'custom';
const modeOf = (color: IconColor | undefined): ColorMode =>
  color === 'theme' ? 'theme' : color?.startsWith('#') ? 'custom' : 'brand';

// Icon search of the logo editor: custom-brand-icons results from /api/icons in a grid
// sized for touch screens, then the color to draw the chosen icon with.
export function IconPicker({ value, onChange }: { value: IconChoice | null; onChange: (choice: IconChoice) => void }) {
  const [query, setQuery] = useState(() => value?.name.replace(/-/g, ' ') ?? '');
  const [results, setResults] = useState<LoadedIcon[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [mode, setMode] = useState<ColorMode>(modeOf(value?.color));
  const [custom, setCustom] = useState(() => normalizeHexColor(value?.color) ?? THEME_ICON_COLOR.toLowerCase());
  // Brand color: known for the icons the automatic logo uses (see BRANDS).
  const brandHex = value ? iconBrandHex(value.name) : undefined;
  const shown: ColorMode = mode === 'brand' && !brandHex ? 'theme' : mode;

  useEffect(() => {
    const text = query.trim();
    if (text.length < MIN_QUERY) {
      setResults([]);
      setStatus('idle');
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setStatus('loading');
      const response = await api.get<IconData[]>(
        `/api/icons/search?q=${encodeURIComponent(text)}&limit=${RESULTS}`, controller.signal);
      if (controller.signal.aborted) return;
      if (!response.success || !Array.isArray(response.result)) {
        setStatus('error');
        return;
      }
      const icons = response.result.map(loadIcon).filter((icon): icon is LoadedIcon => icon !== null);
      icons.forEach(rememberIcon);
      setResults(icons);
      setStatus('done');
    }, DEBOUNCE_MS);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query]);

  // Stored color: the brand color only when the icon has one.
  const colorFor = (next: ColorMode, hasBrand: boolean): IconColor =>
    next === 'custom' ? custom as IconColor : next === 'brand' && hasBrand ? 'brand' : 'theme';

  function pick(icon: LoadedIcon) {
    onChange({ set: icon.set, name: icon.name, color: colorFor(mode, Boolean(iconBrandHex(icon.name))) });
  }

  function changeColor(next: ColorMode, hex = custom) {
    setMode(next);
    if (next === 'custom') setCustom(hex);
    if (value) onChange({ ...value, color: next === 'custom' ? hex as IconColor : colorFor(next, Boolean(brandHex)) });
  }

  const message = status === 'loading' ? 'Recherche…'
    : status === 'error' ? 'Recherche indisponible.'
    : status === 'done' && !results.length ? 'Aucune icône trouvée.'
    : status === 'idle' ? 'Exemples : sonnette, prise, aqara, apple.' : '';

  return <div className="space-y-3">
    <label className="block text-gray-300">Rechercher une icône
      <input type="search" inputMode="search" enterKeyHint="search" autoComplete="off" spellCheck={false}
        placeholder="sonnette, caméra, apple…" maxLength={64}
        className="mt-1 w-full rounded-lg border border-gray-700 bg-[#222] p-2 text-base text-white"
        value={query} onChange={event => setQuery(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }} />
    </label>
    <p aria-live="polite" className="text-xs text-gray-400">{message}</p>
    {results.length > 0 && <div role="list" aria-label="Icônes trouvées"
      className="grid max-h-60 grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1.5 overflow-y-auto overscroll-contain rounded-lg border border-gray-800 p-1.5">
      {results.map(icon => {
        const selected = value?.set === icon.set && value.name === icon.name;
        const label = icon.name;
        return <div role="listitem" key={`${icon.set}:${icon.name}`} className="min-w-0">
          <button type="button" aria-pressed={selected} aria-label={label} title={label} onClick={() => pick(icon)}
            className={`flex h-14 w-full touch-manipulation items-center justify-center rounded-lg border ${
              selected ? 'border-blue-400 bg-blue-500/20' : 'border-transparent bg-black/30 active:bg-white/10'}`}>
            <IconNodesSvg nodes={icon.nodes} width={icon.width} height={icon.height} size={24}
              color={iconColor('brand', icon.name)} />
          </button>
        </div>;
      })}
    </div>}
    {value && <p className="break-all text-xs text-gray-300">Choix : {value.name}</p>}
    <fieldset className="space-y-2">
      <legend className="text-gray-300">Couleur</legend>
      <div className="grid grid-cols-3 gap-1.5 text-xs">
        {([['brand', 'De la marque'], ['theme', 'Du thème'], ['custom', 'Personnalisée']] as const).map(([option, text]) =>
          <button key={option} type="button" aria-pressed={shown === option} onClick={() => changeColor(option)}
            disabled={option === 'brand' && !brandHex}
            className={`min-h-10 touch-manipulation rounded-lg border px-1 py-2 disabled:opacity-40 ${
              shown === option ? 'border-blue-400 bg-blue-500/20 text-white' : 'border-gray-700 text-gray-300'}`}>
            {text}
          </button>)}
      </div>
      {shown === 'custom' && <label className="flex items-center gap-3 text-xs text-gray-400">Couleur personnalisée
        <input type="color" className="h-10 w-14 rounded border border-gray-700 bg-transparent" value={custom}
          onChange={event => { const hex = normalizeHexColor(event.target.value); if (hex) changeColor('custom', hex); }} />
      </label>}
      {value && !brandHex && <p className="text-xs text-gray-400">Pas de couleur de marque connue pour cette icône.</p>}
    </fieldset>
  </div>;
}
