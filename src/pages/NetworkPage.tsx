import { pinchZoom } from '../utils/pinchZoom';
import { DevicesList } from '../components/widgets/DevicesList';
import { PortRates } from '../components/widgets/PortRates';
import { wifiSignal } from '../utils/wifiSignal';
import { repeaterLink, useDeviceModal } from '../components/modals/DeviceModal';
import React, { useEffect, useRef, useMemo, useState, useCallback } from 'react';
import {
  ChevronLeft,
  Globe,
  Wifi,
  Cable,
  Router,
  Radio,
  RefreshCw,
  ZoomIn,
  ZoomOut,
  Maximize,
  Search,
  X,
  SlidersHorizontal
} from 'lucide-react';
import { DeviceLogo, logoUrl } from '../components/ui/DeviceLogo';
import { useLanStore } from '../stores/lanStore';
import { useConnectionStore } from '../stores/connectionStore';
import { useCapabilitiesStore } from '../stores/capabilitiesStore';
import { usePolling } from '../hooks/usePolling';
import { formatSpeed } from '../utils/constants';
import { addRates, formatRate, maxRate, missingRateReason, type Rate } from '../utils/deviceRates';
import {
  computeNetworkLayout,
  fitNetworkView,
  getNetworkColumnLimit,
  CARD_WIDTH,
  CARD_HEIGHT,
  REPEATER_CARD_HEIGHT,
  HUB_HALF_WIDTH,
  ISP_HALF_WIDTH,
  type PositionedNode
} from '../utils/networkLayout';
import {
  computeNetworkHighlight,
  countNetworkFilterOptions,
  hasActiveSpotlightFilter,
  type NetworkBandFilter,
  type NetworkSignalFilter
} from '../utils/networkHighlight';
import type { Device } from '../types';

interface NetworkPageProps {
  onBack: () => void;
}

// ──── Pan & Zoom constants ────
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.15;
const ZOOM_WHEEL_FACTOR = 0.001;

function formatBandBadge(band?: string): string | null {
  if (!band) return null;
  const lower = band.toLowerCase();
  if (lower.includes('6g')) return '6G';
  if (lower.includes('5g')) return '5G';
  if (lower.includes('2d4') || lower.includes('2g4') || lower.includes('2.4')) return '2.4G';
  return band.toUpperCase();
}

// ──── Animated SVG flow line ────
const FlowLine: React.FC<{
  x1: number; y1: number;
  x2: number; y2: number;
  pathD?: string;
  isWifi: boolean;
  active: boolean;
  index: number;
  dimmed?: boolean;
}> = ({ x1, y1, x2, y2, pathD, isWifi, active, index, dimmed = false }) => {
  const color = active ? (isWifi ? '#3b82f6' : '#10b981') : '#374151';
  const id = `flow-${index}`;

  // Fallback cubic bézier if no pre-computed routed path was supplied
  const dx = x2 - x1;
  const cx1 = x1 + dx * 0.4;
  const cy1 = y1;
  const cx2 = x1 + dx * 0.6;
  const cy2 = y2;
  const resolvedPathD = pathD ?? `M${x1},${y1} C${cx1},${cy1} ${cx2},${cy2} ${x2},${y2}`;

  // Compute path length estimate for animation
  const dy = y2 - y1;
  const dist = Math.sqrt(dx * dx + dy * dy);

  // WiFi: clean accelerating particle stream; Ethernet: single dot on solid line
  const PARTICLE_COUNT = 8;
  // Stagger offsets so particles are evenly spaced along the path
  const baseDur = 1.8 + (index % 3) * 0.3;

  return (
    <g
      style={{
        opacity: dimmed ? 0.12 : 1,
        transition: 'opacity 0.2s ease',
      }}
      pointerEvents="none"
    >
      {/* Background path */}
      {isWifi && active ? (
        // WiFi: dashed faint trail
        <path
          d={resolvedPathD}
          fill="none"
          stroke={color}
          strokeWidth={1.5}
          strokeOpacity={0.22}
          strokeLinecap="round"
          strokeDasharray="6 10"
        />
      ) : (
        // Ethernet / inactive: solid line
        <path
          d={resolvedPathD}
          fill="none"
          stroke={color}
          strokeWidth={active ? 2.5 : 1.5}
          strokeOpacity={active ? 0.28 : 0.15}
          strokeLinecap="round"
        />
      )}

      {/* Animated particles (only for active devices) */}
      {active && isWifi && (
        <>
          {/* Stream of accelerating dots along the curve */}
          {Array.from({ length: PARTICLE_COUNT }).map((_, pi) => {
            // Each particle has a slightly different duration (accelerating feel)
            // Earlier particles are faster, later ones slower — creates a burst effect
            const dur = baseDur + pi * 0.15;
            // Stagger start using negative begin offset (SVG trick)
            const delay = (pi / PARTICLE_COUNT) * baseDur;
            // Particle size: leading particles are bigger
            const r = 3.2 - pi * 0.3;
            const opacity = 0.95 - pi * 0.1;

            return (
              <g key={pi}>
                {/* Colored dot */}
                <circle r={Math.max(r, 1.2)} fill={color} opacity={opacity}>
                  <animateMotion
                    dur={`${dur}s`}
                    repeatCount="indefinite"
                    begin={`-${delay}s`}
                    path={resolvedPathD}
                    calcMode="spline"
                    keyTimes="0;1"
                    keySplines="0.4 0 0.2 1"
                  />
                </circle>
                {/* White core on the first 2 particles for extra glow */}
                {pi < 2 && (
                  <circle r={Math.max(r * 0.5, 0.8)} fill="white" opacity={0.7}>
                    <animateMotion
                      dur={`${dur}s`}
                      repeatCount="indefinite"
                      begin={`-${delay}s`}
                      path={resolvedPathD}
                      calcMode="spline"
                      keyTimes="0;1"
                      keySplines="0.4 0 0.2 1"
                    />
                  </circle>
                )}
              </g>
            );
          })}
        </>
      )}

      {/* Ethernet active: gradient sweep + single dot */}
      {active && !isWifi && (
        <>
          <path
            d={resolvedPathD}
            fill="none"
            stroke={`url(#${id})`}
            strokeWidth={3}
            strokeLinecap="round"
          />
          <defs>
            <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={x1} y1={y1} x2={x2} y2={y2}>
              <stop offset="0%" stopColor={color} stopOpacity="0" />
              <stop offset="50%" stopColor={color} stopOpacity="0.8" />
              <stop offset="100%" stopColor={color} stopOpacity="0" />
              <animateTransform
                attributeName="gradientTransform"
                type="translate"
                values={`-${dist},0; ${dist},0`}
                dur={`${2 + (index % 3) * 0.5}s`}
                repeatCount="indefinite"
              />
            </linearGradient>
          </defs>
          <circle r="3.5" fill={color} opacity="0.9">
            <animateMotion
              dur={`${2.5 + (index % 4) * 0.4}s`}
              repeatCount="indefinite"
              path={resolvedPathD}
            />
          </circle>
          <circle r="2" fill="white" opacity="0.7">
            <animateMotion
              dur={`${2.5 + (index % 4) * 0.4}s`}
              repeatCount="indefinite"
              path={resolvedPathD}
            />
          </circle>
        </>
      )}
    </g>
  );
};

// ──── Device / Repeater node card ────
const DeviceNode: React.FC<{
  node: PositionedNode;
  parentName?: string;
  rateDown: Rate;
  rateUp: Rate;
  missingRate: string | null;
  portName?: string;
  isHighlighted: boolean;
  isDimmed: boolean;
  isSelected: boolean;
  didDragRef: React.MutableRefObject<boolean>;
  onHover: (id: string | null) => void;
  onSelect: (id: string) => void;
}> = ({
  node,
  parentName,
  rateDown,
  rateUp,
  missingRate,
  portName,
  isHighlighted,
  isDimmed,
  isSelected,
  didDragRef,
  onHover,
  onSelect,
}) => {
  const { device, x, y, isRepeaterNode, childCount } = node;
  const rawDown = device.active ? rateDown : 0;
  const rawUp = device.active ? rateUp : 0;
  const cardHeight = isRepeaterNode ? REPEATER_CARD_HEIGHT : CARD_HEIGHT;
  const bandLabel = device.connection === 'wifi' ? formatBandBadge(device.accessPoint?.band) : null;
  const signal = device.active && device.connection === 'wifi' ? device.accessPoint?.signal : undefined;
  const quality = wifiSignal(signal);
  const wifiLabel = quality ? `Wi-Fi · ${quality.label} (${signal} dBm)`
    : device.active ? 'Wi-Fi · Signal indisponible' : 'Wi-Fi · Hors ligne';
  const formattedMac = device.mac ? device.mac.toUpperCase() : null;

  const tooltip = [
    device.name,
    device.ip,
    formattedMac,
    parentName ? `Connecté via ${parentName}` : undefined,
    bandLabel ? `Bande ${bandLabel}` : undefined,
    device.connection === 'wifi' ? wifiLabel : undefined,
    missingRate,
  ]
    .filter(Boolean)
    .join(' • ');

  const cardClasses = isRepeaterNode
    ? `bg-[#110e1c]/95 border rounded-xl px-2.5 py-1.5 ${
        isSelected || isHighlighted
          ? 'border-violet-400 shadow-[0_0_20px_rgba(139,92,246,0.28)]'
          : 'border-violet-500/40 hover:border-violet-400/70'
      }`
    : `bg-[#0b0b0b]/90 border rounded-xl px-2 py-1.5 ${
        isSelected || isHighlighted
          ? 'border-blue-400/80 shadow-[0_0_16px_rgba(59,130,246,0.22)]'
          : 'border-gray-800/70 hover:border-gray-600/80'
      }`;

  return (
    <foreignObject
      x={x - CARD_WIDTH / 2}
      y={y - cardHeight / 2}
      width={CARD_WIDTH}
      height={cardHeight}
      overflow="visible"
      style={{
        opacity: isDimmed ? 0.2 : 1,
        transition: 'opacity 0.2s ease',
      }}
    >
      <div
        className={`w-full h-full flex flex-col items-center justify-center gap-0.5 select-none cursor-pointer transition-colors ${cardClasses}`}
        title={tooltip}
        role="button"
        tabIndex={0}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(device.id);
          }
        }}
        onPointerEnter={e => { if (e.pointerType === 'mouse') onHover(device.id); }}
        onPointerLeave={e => { if (e.pointerType === 'mouse') onHover(null); }}
        onClick={(e) => {
          e.stopPropagation();
          if (didDragRef.current) return;
          onSelect(device.id);
        }}
      >
        <div className="w-8 h-8 flex items-center justify-center shrink-0">
          <DeviceLogo device={device} />
        </div>
        <span
          className={`text-[11px] font-semibold text-center leading-tight max-w-[138px] truncate ${
            isRepeaterNode
              ? 'text-violet-100'
              : device.active
                ? 'text-white'
                : 'text-gray-500'
          }`}
        >
          {device.name}
        </span>
        {isRepeaterNode && (
          <span className="text-center text-[9px] px-1.5 py-0.5 rounded-full bg-violet-500/20 text-violet-300 border border-violet-500/30 font-medium leading-none">
            {device.isRepeater && <>{repeaterLink(device, false)} · </>}{childCount} appareil{childCount > 1 ? 's' : ''}
          </span>
        )}
        {device.ip && (
          <span className="text-[9px] text-gray-500 font-mono leading-tight">{device.ip}</span>
        )}
        {formattedMac && (
          <span className="text-[8.5px] text-gray-500/80 font-mono leading-tight tracking-tight whitespace-nowrap">
            {formattedMac}
          </span>
        )}
        <div className="flex items-center gap-1 text-[9px] leading-tight">
          {device.connection === 'unknown' ? null : device.connection === 'wifi' ? (
            <Wifi
              size={12}
              strokeWidth={2.5}
              role="img"
              aria-label={wifiLabel}
              className={device.active ? quality?.color ?? 'text-blue-400' : 'text-gray-600'}
            />
          ) : (
            <Cable size={8} className={device.active ? 'text-emerald-400' : 'text-gray-600'} />
          )}
          {bandLabel && (
            <span className="px-1 rounded bg-blue-500/15 text-blue-300 text-[8px] font-medium">
              {bandLabel}
            </span>
          )}
          {rawDown === null && rawUp === null && portName ? (
            <span className="truncate text-gray-400">{portName}</span>
          ) : (
            <>
              <span
                className={`whitespace-nowrap tabular-nums ${
                  rawDown > 0
                    ? 'text-blue-400 font-medium'
                    : device.active
                      ? 'text-gray-500'
                      : 'text-gray-600'
                }`}
              >
                ↓ {formatRate(rawDown)}
              </span>
              <span
                className={`whitespace-nowrap tabular-nums ${
                  rawUp > 0
                    ? 'text-emerald-400 font-medium'
                    : device.active
                      ? 'text-gray-500'
                      : 'text-gray-600'
                }`}
              >
                ↑ {formatRate(rawUp)}
              </span>
            </>
          )}
        </div>
      </div>
    </foreignObject>
  );
};

// ──── Freebox router icons by model (from homarr-labs CDN) ────
const FREEBOX_ICONS: Record<string, string> = {
  ultra: 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/png/freebox-pop.png',
  delta: 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/png/freebox-pop.png',
  pop:   'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/png/freebox-pop.png',
};
const DEFAULT_FREEBOX_ICON = 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/png/freebox-pop.png';

// ──── Freebox central hub node ────
const FreeboxHub: React.FC<{
  x: number;
  y: number;
  modelName: string;
  model: string;
  connectionStatus: { rate_down: number; rate_up: number; state: string } | null;
  dimmed?: boolean;
}> = ({ x, y, modelName, model, connectionStatus, dimmed = false }) => {
  const speedDown = connectionStatus ? formatSpeed(connectionStatus.rate_down) : '--';
  const speedUp = connectionStatus ? formatSpeed(connectionStatus.rate_up) : '--';
  const isUp = connectionStatus?.state === 'up';
  const [imgFailed, setImgFailed] = useState(false);

  const iconSrc = FREEBOX_ICONS[model] || DEFAULT_FREEBOX_ICON;

  return (
    <foreignObject
      x={x - 60}
      y={y - 50}
      width="120"
      height="110"
      overflow="visible"
      style={{ opacity: dimmed ? 0.2 : 1, transition: 'opacity 0.2s ease' }}
    >
      <div className="flex flex-col items-center gap-1 select-none">
        <div className="w-14 h-14 flex items-center justify-center">
          {imgFailed ? (
            <Router className={`w-8 h-8 ${isUp ? 'text-blue-400' : 'text-gray-500'}`} />
          ) : (
            <img
              src={iconSrc}
              alt={`${modelName} icon`}
              className="w-11 h-11 object-contain select-none pointer-events-none"
              draggable={false}
              onError={() => setImgFailed(true)}
            />
          )}
        </div>
        <span className="text-xs font-bold text-white text-center">{modelName}</span>
        <div className="flex items-center gap-2 text-[9px]">
          <span className="text-blue-400">↓ {speedDown}</span>
          <span className="text-emerald-400">↑ {speedUp}</span>
        </div>
      </div>
    </foreignObject>
  );
};

// ──── ISP node ────
const IspNode: React.FC<{ x: number; y: number; dimmed?: boolean }> = ({ x, y, dimmed = false }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const url = logoUrl('free.fr');

  return (
    <foreignObject
      x={x - 45}
      y={y - 35}
      width="90"
      height="80"
      overflow="visible"
      style={{ opacity: dimmed ? 0.2 : 1, transition: 'opacity 0.2s ease' }}
    >
      <div className="flex flex-col items-center gap-1 select-none">
        <div className="w-11 h-11 flex items-center justify-center">
          {(!url || imgFailed) ? (
            <Globe className="w-6 h-6 text-red-400" />
          ) : (
            <img
              src={url}
              alt="Free ISP logo in PNG format"
              className="w-9 h-9 object-contain select-none pointer-events-none"
              draggable={false}
              onError={() => setImgFailed(true)}
            />
          )}
        </div>
        <span className="text-[10px] font-semibold text-red-400">ISP</span>
      </div>
    </foreignObject>
  );
};

// ──── Main page ────
export const NetworkPage: React.FC<NetworkPageProps> = ({ onBack }) => {
  const { devices, ports, isRefreshing, fetchDevices } = useLanStore();
  const { status } = useConnectionStore();
  const { capabilities } = useCapabilitiesStore();
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const portsPanelRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const [filter, setFilter] = useState<'all' | 'active'>('active');

  // ──── Selection & hover highlighting state ────
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const { openDevice, modal } = useDeviceModal(devices);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // ──── Spotlight filter & search state ────
  const [bandFilter, setBandFilter] = useState<NetworkBandFilter | null>(null);
  const [signalFilter, setSignalFilter] = useState<NetworkSignalFilter | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // ──── Pan & Zoom state ────
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [listView, setListView] = useState(() => window.innerWidth < 768);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ start: { x: number; y: number }[]; zoom: number; pan: { x: number; y: number } } | null>(null);
  const didDragRef = useRef(false);
  const panStart = useRef({ x: 0, y: 0 });
  const panOrigin = useRef({ x: 0, y: 0 });
  const hasAutoFittedRef = useRef(false);
  const prevFilterRef = useRef(filter);

  // Clamp zoom value
  const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

  // Zoom toward a screen point (for wheel zoom)
  const zoomAtPoint = useCallback((newZoom: number, screenX: number, screenY: number) => {
    const clamped = clampZoom(newZoom);
    if (!containerRef.current) { setZoom(clamped); return; }
    const rect = containerRef.current.getBoundingClientRect();
    const cx = screenX - rect.left;
    const cy = screenY - rect.top;
    const ratio = clamped / zoom;
    setPan(p => ({
      x: cx - ratio * (cx - p.x),
      y: cy - ratio * (cy - p.y),
    }));
    setZoom(clamped);
  }, [zoom]);

  // Zoom toward the container center (for +/- buttons)
  const zoomAtCenter = useCallback((newZoom: number) => {
    if (!containerRef.current) {
      setZoom(clampZoom(newZoom));
      return;
    }
    const rect = containerRef.current.getBoundingClientRect();
    zoomAtPoint(newZoom, rect.left + rect.width / 2, rect.top + rect.height / 2);
  }, [zoomAtPoint]);

  // Responsive container dimensions
  useEffect(() => {
    const updateDimensions = () => {
      if (window.innerWidth >= 768) setListView(false);
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          setDimensions({
            width: rect.width,
            height: rect.height,
          });
        }
      }
    };
    updateDimensions();
    window.addEventListener('resize', updateDimensions);
    return () => window.removeEventListener('resize', updateDimensions);
  }, [listView]);

  // Prevent default wheel on the container (passive: false required)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const prevent = (e: WheelEvent) => e.preventDefault();
    el.addEventListener('wheel', prevent, { passive: false });
    return () => el.removeEventListener('wheel', prevent);
  }, []);

  // Live polling every 3s while viewing the network topology graph
  usePolling(fetchDevices, {
    enabled: true,
    interval: 3000,
    immediate: true,
  });

  const modelName = capabilities?.modelName || 'Freebox';

  const columnLimit = getNetworkColumnLimit(dimensions.width, dimensions.height);
  const layout = useMemo(
    () => computeNetworkLayout(devices, filter, columnLimit),
    [devices, filter, columnLimit]
  );

  // Fit topology graph into container viewport
  const fitToView = useCallback((targetW: number, targetH: number) => {
    if (!dimensions.width || !dimensions.height || !targetW || !targetH) return;
    const canvas = containerRef.current?.getBoundingClientRect();
    const panel = portsPanelRef.current?.getBoundingClientRect();
    const { zoom: nextZoom, x, y } = fitNetworkView(
      { width: targetW, height: targetH },
      dimensions,
      MIN_ZOOM,
      // No width when the panel is hidden, on phones
      canvas && panel?.width ? { right: panel.right - canvas.left, top: panel.top - canvas.top } : undefined
    );
    setZoom(nextZoom);
    setPan({ x, y });
  }, [dimensions]);

  // Refit on resize, but keep manual pan and zoom during device polling.
  const previousDimensions = useRef(dimensions);
  useEffect(() => {
    if (dimensions.width === 0 || dimensions.height === 0) return;

    if (prevFilterRef.current !== filter || previousDimensions.current !== dimensions) {
      previousDimensions.current = dimensions;
      hasAutoFittedRef.current = devices.length > 0;
      prevFilterRef.current = filter;
      fitToView(layout.width, layout.height);
      return;
    }

    if (!hasAutoFittedRef.current && devices.length > 0) {
      hasAutoFittedRef.current = true;
      fitToView(layout.width, layout.height);
    }
  }, [dimensions.width, dimensions.height, devices.length, filter, layout.width, layout.height, fitToView]);

  // ──── Mouse pan handlers (do not capture before drag threshold so card clicks work) ────
  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const points = pointers.current;
    if (points.size >= 2) return;
    const rect = e.currentTarget.getBoundingClientRect();
    points.set(e.pointerId, { x: e.clientX - rect.left, y: e.clientY - rect.top });
    if (points.size === 2) {
      pinch.current = { start: [...points.values()], zoom, pan };
      didDragRef.current = true;
      for (const id of points.keys()) e.currentTarget.setPointerCapture(id);
      return;
    }
    didDragRef.current = false;
    panStart.current = { x: e.clientX, y: e.clientY };
    panOrigin.current = { ...pan };
  }, [pan, zoom]);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    const points = pointers.current;
    if (!points.has(e.pointerId)) return;
    const rect = e.currentTarget.getBoundingClientRect();
    points.set(e.pointerId, { x: e.clientX - rect.left, y: e.clientY - rect.top });
    if (pinch.current && points.size === 2) {
      const initial = pinch.current;
      const next = pinchZoom(initial.start, [...points.values()], initial.pan, initial.zoom, MIN_ZOOM, MAX_ZOOM);
      setZoom(next.zoom);
      setPan(next.pan);
      return;
    }
    const dx = e.clientX - panStart.current.x;
    const dy = e.clientY - panStart.current.y;
    if (!didDragRef.current && Math.hypot(dx, dy) >= 5) {
      didDragRef.current = true;
      setIsPanning(true);
      containerRef.current?.setPointerCapture?.(e.pointerId);
    }
    if (didDragRef.current) {
      setPan({ x: panOrigin.current.x + dx, y: panOrigin.current.y + dy });
    }
  }, []);

  const handlePointerUp = useCallback((e: React.PointerEvent) => {
    if (!pointers.current.delete(e.pointerId)) return;
    pinch.current = null;
    const [remaining] = pointers.current.values();
    if (remaining) {
      const rect = e.currentTarget.getBoundingClientRect();
      panStart.current = { x: remaining.x + rect.left, y: remaining.y + rect.top };
      panOrigin.current = pan;
      return;
    }
    setIsPanning(false);
    if (containerRef.current?.hasPointerCapture?.(e.pointerId)) {
      containerRef.current.releasePointerCapture(e.pointerId);
    }
    if (didDragRef.current) {
      setTimeout(() => {
        didDragRef.current = false;
      }, 0);
    }
  }, [pan]);

  // ──── Wheel zoom ────
  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    const delta = -e.deltaY * ZOOM_WHEEL_FACTOR;
    const newZoom = clampZoom(zoom * (1 + delta));
    zoomAtPoint(newZoom, e.clientX, e.clientY);
  }, [zoom, zoomAtPoint]);

  // ──── Spotlight filters & highlight computation ────
  const spotlight = useMemo(
    () => ({ band: bandFilter, signal: signalFilter, query: searchQuery }),
    [bandFilter, signalFilter, searchQuery]
  );
  const filterActive = hasActiveSpotlightFilter(spotlight);
  const activeFilterCount =
    (bandFilter ? 1 : 0) + (signalFilter ? 1 : 0) + (searchQuery.trim() ? 1 : 0);

  const filterCounts = useMemo(
    () => countNetworkFilterOptions(layout.nodes),
    [layout.nodes]
  );
  const show6ghz = Boolean(capabilities?.wifi6ghz || filterCounts.bands['6GHz'] > 0);

  const highlight = useMemo(
    () =>
      computeNetworkHighlight({
        nodes: layout.nodes,
        edges: layout.edges,
        hoveredId,
        selectedId,
        spotlight,
      }),
    [layout.nodes, layout.edges, hoveredId, selectedId, spotlight]
  );

  const mobileListDevices = useMemo(() => {
    if (!filterActive) return layout.nodes.map((node) => node.device);
    return layout.nodes
      .filter((node) => highlight.matchedNodeIds.has(node.device.id))
      .map((node) => node.device);
  }, [filterActive, layout.nodes, highlight.matchedNodeIds]);

  const toggleBandFilter = useCallback((band: NetworkBandFilter) => {
    setSelectedId(null);
    setBandFilter((prev) => (prev === band ? null : band));
    if (band === 'ethernet') {
      setSignalFilter(null);
    }
  }, []);

  const toggleSignalFilter = useCallback((signal: NetworkSignalFilter) => {
    setSelectedId(null);
    setSignalFilter((prev) => (prev === signal ? null : signal));
    setBandFilter((prev) => (prev === 'ethernet' ? null : prev));
  }, []);

  const resetSpotlightFilters = useCallback(() => {
    setBandFilter(null);
    setSignalFilter(null);
    setSearchQuery('');
  }, []);

  const deviceNameById = useMemo(
    () => new Map<string, string>(devices.map((d) => [d.id, d.name])),
    [devices]
  );

  const repeaterAggRatesById = useMemo(() => {
    const childrenByParent = new Map<string, Device[]>();
    for (const dev of devices) {
      if (!dev.parentId) continue;
      const list = childrenByParent.get(dev.parentId) ?? [];
      list.push(dev);
      childrenByParent.set(dev.parentId, list);
    }

    const agg = new Map<string, { down: Rate; up: Rate }>();
    for (const dev of devices) {
      if (!dev.isRepeater) continue;
      let down: Rate = null;
      let up: Rate = null;
      const visited = new Set<string>([dev.id]);
      const queue: Device[] = [...(childrenByParent.get(dev.id) ?? [])];
      while (queue.length > 0) {
        const child = queue.shift()!;
        if (visited.has(child.id)) continue;
        visited.add(child.id);
        if (child.active) {
          down = addRates(down, child.rateDown);
          up = addRates(up, child.rateUp);
        }
        for (const grandChild of childrenByParent.get(child.id) ?? []) {
          if (!visited.has(grandChild.id)) {
            queue.push(grandChild);
          }
        }
      }
      agg.set(dev.id, { down, up });
    }
    return agg;
  }, [devices]);

  const handleToggleSelect = useCallback((id: string) => {
    setSelectedId((prev) => (prev === id ? null : id));
    openDevice(id);
  }, [openDevice]);

  const activeCount = devices.filter(d => d.active).length;
  const wifiCount = devices.filter(d => d.active && d.connection === 'wifi').length;
  const ethCount = devices.filter(d => d.active && d.connection === 'ethernet').length;

  const mobileList = listView && dimensions.width < 768;
  const zoomPercent = Math.round(zoom * 100);

  const bandOptions: Array<{
    key: NetworkBandFilter;
    label: string;
    count: number;
    activeClasses: string;
    dotColor?: string;
  }> = [
    {
      key: '2.4GHz',
      label: '2.4 GHz',
      count: filterCounts.bands['2.4GHz'],
      activeClasses: 'bg-emerald-500/20 border-emerald-500/60 text-emerald-300',
      dotColor: 'bg-emerald-400',
    },
    {
      key: '5GHz',
      label: '5 GHz',
      count: filterCounts.bands['5GHz'],
      activeClasses: 'bg-violet-500/20 border-violet-500/60 text-violet-300',
      dotColor: 'bg-violet-400',
    },
    ...(show6ghz
      ? [
          {
            key: '6GHz' as NetworkBandFilter,
            label: '6 GHz',
            count: filterCounts.bands['6GHz'],
            activeClasses: 'bg-cyan-500/20 border-cyan-500/60 text-cyan-300',
            dotColor: 'bg-cyan-400',
          },
        ]
      : []),
    {
      key: 'ethernet',
      label: 'Ethernet',
      count: filterCounts.bands.ethernet,
      activeClasses: 'bg-emerald-500/20 border-emerald-500/60 text-emerald-300',
    },
  ];

  const signalOptions: Array<{
    key: NetworkSignalFilter;
    label: string;
    title: string;
    count: number;
    dotColor: string;
    activeClasses: string;
  }> = [
    {
      key: 'Fort',
      label: 'Fort',
      title: 'Signal fort (≥ -60 dBm)',
      count: filterCounts.signals.Fort,
      dotColor: 'bg-emerald-400',
      activeClasses: 'bg-emerald-500/20 border-emerald-500/60 text-emerald-300',
    },
    {
      key: 'Moyen',
      label: 'Moyen',
      title: 'Signal moyen (-70 à -61 dBm)',
      count: filterCounts.signals.Moyen,
      dotColor: 'bg-amber-400',
      activeClasses: 'bg-amber-500/20 border-amber-500/60 text-amber-300',
    },
    {
      key: 'Faible',
      label: 'Faible',
      title: 'Signal faible (< -70 dBm)',
      count: filterCounts.signals.Faible,
      dotColor: 'bg-red-400',
      activeClasses: 'bg-red-500/20 border-red-500/60 text-red-300',
    },
  ];

  return (
    <div className="min-h-screen bg-[#050505] text-gray-300">
      {modal}
      {/* Header */}
      <div className="sticky top-0 z-30 bg-[#0a0a0a]/95 backdrop-blur-md border-b border-gray-800">
        <div className="max-w-[1920px] mx-auto px-2 py-2 md:px-4 md:py-3 flex items-center justify-between">
          <div className="flex items-center gap-1 md:gap-3">
            <button
              aria-label="Retour"
              onClick={onBack}
              className="p-2 hover:bg-gray-800 rounded-lg transition-colors"
            >
              <ChevronLeft size={20} />
            </button>
            <h1 className="text-lg font-bold text-white">Réseau</h1>
            <div className="hidden lg:flex items-center gap-3 ml-4 text-xs text-gray-500">
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                {activeCount} actifs
              </span>
              <span className="flex items-center gap-1">
                <Wifi size={10} className="text-blue-400" />
                {wifiCount}
              </span>
              <span className="flex items-center gap-1">
                <Cable size={10} className="text-emerald-400" />
                {ethCount}
              </span>
              {layout.stats.repeaterCount > 0 && (
                <span className="flex items-center gap-1 text-violet-400">
                  <Radio size={10} />
                  {layout.stats.repeaterCount} répéteur{layout.stats.repeaterCount > 1 ? 's' : ''}
                  {layout.stats.repeaterClientCount > 0 && (
                    <span className="text-gray-500">
                      ({layout.stats.repeaterClientCount} reliés)
                    </span>
                  )}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden md:inline-flex items-center gap-1.5 text-[11px] text-gray-500 px-2 py-1 rounded-lg bg-[#121212] border border-gray-800/80">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Auto 3s
            </span>
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((open) => !open)}
              aria-label="Filtres et recherche"
              aria-expanded={mobileFiltersOpen}
              className={`md:hidden min-h-10 px-2.5 rounded-lg border text-xs flex items-center gap-1.5 transition-colors ${
                mobileFiltersOpen || filterActive
                  ? 'bg-blue-500/15 border-blue-500/50 text-blue-300'
                  : 'bg-gray-800 border-gray-700 text-gray-200'
              }`}
            >
              <SlidersHorizontal size={14} />
              {activeFilterCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-blue-500/30 text-blue-200 text-[10px] font-semibold tabular-nums leading-none">
                  {activeFilterCount}
                </span>
              )}
            </button>
            <button className="md:hidden min-h-10 rounded-lg bg-gray-800 px-3 text-xs text-gray-100"
              onClick={() => { window.scrollTo(0, 0); setListView(value => !value); }}>
              {mobileList ? 'Graphique' : 'Liste'}
            </button>
            <button
              onClick={() => setFilter(f => f === 'all' ? 'active' : 'all')}
              className={`max-md:min-h-10 text-xs px-3 py-1.5 rounded-lg border transition-colors ${
                filter === 'active'
                  ? 'bg-emerald-900/30 border-emerald-700/50 text-emerald-400'
                  : 'bg-[#151515] border-gray-700 text-gray-400'
              }`}
            >
              <span className="md:hidden">{filter === 'active' ? 'Actifs' : 'Tous'}</span>
              <span className="hidden md:inline">{filter === 'active' ? 'Actifs uniquement' : 'Tous les appareils'}</span>
            </button>
            <button
              onClick={() => fetchDevices()}
              className="p-2 hover:bg-gray-800 rounded-lg transition-colors text-gray-400 hover:text-white"
              title="Rafraîchir"
            >
              <RefreshCw size={16} className={isRefreshing ? 'animate-spin text-blue-400' : ''} />
            </button>
          </div>
        </div>

        {/* Spotlight filter & search bar */}
        <div
          className={`${mobileFiltersOpen ? 'block' : 'hidden'} md:block ${
            !mobileList
              ? 'max-md:absolute max-md:left-0 max-md:right-0 max-md:top-full max-md:z-30 max-md:bg-[#0a0a0a]/95 max-md:backdrop-blur-md max-md:border-b max-md:border-gray-800 max-md:shadow-2xl'
              : 'border-t border-gray-800/70'
          } md:border-t md:border-gray-800/70`}
        >
          <div className="max-w-[1920px] mx-auto px-3 py-2 md:px-4 flex flex-wrap items-center gap-2 md:gap-3">
            {/* Search by name, IP, or MAC */}
            <div className="relative flex-1 min-w-[180px] sm:flex-none sm:w-56 lg:w-64">
              <Search
                size={13}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSelectedId(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setSearchQuery('');
                    e.currentTarget.blur();
                  }
                }}
                placeholder="Rechercher un appareil…"
                aria-label="Rechercher un appareil par nom, IP ou MAC"
                className="w-full bg-[#141414] border border-gray-800 focus:border-blue-500/70 rounded-lg pl-8 pr-7 py-1.5 text-xs text-gray-200 placeholder:text-gray-500 outline-none transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Effacer la recherche"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-gray-500 hover:text-gray-200 rounded transition-colors"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            {/* Frequency band / connection chips */}
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrer par bande de fréquence">
              <span className="text-[11px] text-gray-500 hidden xl:inline mr-0.5">Bande</span>
              {bandOptions.map((opt) => {
                const active = bandFilter === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleBandFilter(opt.key)}
                    className={`px-2 py-1 rounded-lg border text-[11px] font-medium transition-colors flex items-center gap-1.5 ${
                      active
                        ? opt.activeClasses
                        : opt.count > 0
                          ? 'bg-[#141414] border-gray-800 text-gray-300 hover:border-gray-700 hover:text-white'
                          : 'bg-[#111111] border-gray-800/60 text-gray-500 hover:border-gray-700 hover:text-gray-300'
                    }`}
                  >
                    {opt.key === 'ethernet' ? (
                      <Cable size={11} className={active ? 'text-emerald-300' : 'text-emerald-400/80'} />
                    ) : (
                      <span className={`w-1.5 h-1.5 rounded-full ${opt.dotColor}`} />
                    )}
                    <span>{opt.label}</span>
                    <span className="text-[10px] opacity-70 tabular-nums">({opt.count})</span>
                  </button>
                );
              })}
            </div>

            {/* Wi-Fi signal strength chips */}
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrer par force du signal Wi-Fi">
              <span className="text-[11px] text-gray-500 hidden xl:inline mr-0.5">Signal</span>
              {signalOptions.map((opt) => {
                const active = signalFilter === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    title={opt.title}
                    aria-pressed={active}
                    onClick={() => toggleSignalFilter(opt.key)}
                    className={`px-2 py-1 rounded-lg border text-[11px] font-medium transition-colors flex items-center gap-1.5 ${
                      active
                        ? opt.activeClasses
                        : opt.count > 0
                          ? 'bg-[#141414] border-gray-800 text-gray-300 hover:border-gray-700 hover:text-white'
                          : 'bg-[#111111] border-gray-800/60 text-gray-500 hover:border-gray-700 hover:text-gray-300'
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${opt.dotColor}`} />
                    <span>{opt.label}</span>
                    <span className="text-[10px] opacity-70 tabular-nums">({opt.count})</span>
                  </button>
                );
              })}
            </div>

            {/* Active filter match count + reset */}
            {filterActive && (
              <div className="flex items-center gap-2 ml-auto">
                <span
                  className={`text-[11px] font-mono tabular-nums px-2 py-1 rounded-lg border ${
                    highlight.matchCount === 0
                      ? 'bg-red-500/15 border-red-500/40 text-red-300'
                      : 'bg-blue-500/15 border-blue-500/40 text-blue-300'
                  }`}
                >
                  {highlight.matchCount} / {layout.nodes.length}
                </span>
                <button
                  type="button"
                  onClick={resetSpotlightFilters}
                  className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-lg bg-[#161616] border border-gray-700 text-gray-300 hover:text-white hover:border-gray-600 transition-colors"
                >
                  <X size={12} />
                  Réinitialiser
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {mobileList && (
        <div className="px-3 py-4">
          {ports.length > 0 && (
            <div className="mb-4 rounded-xl border border-gray-800 bg-[#121212] p-3">
              <PortRates ports={ports} />
            </div>
          )}
          {filterActive && mobileListDevices.length === 0 ? (
            <div className="bg-[#121212] border border-gray-800 rounded-xl p-6 text-center space-y-3">
              <p className="text-sm text-gray-400">
                Aucun appareil ne correspond aux filtres actifs.
              </p>
              <button
                type="button"
                onClick={resetSpotlightFilters}
                className="inline-flex items-center gap-1.5 text-xs px-3 py-2 rounded-lg bg-blue-500/20 border border-blue-500/40 text-blue-300 hover:bg-blue-500/30 transition-colors"
              >
                <X size={13} />
                Réinitialiser les filtres
              </button>
            </div>
          ) : (
            <DevicesList devices={mobileListDevices} />
          )}
        </div>
      )}
      {/* Network topology canvas — pannable & zoomable */}
      <div
        ref={containerRef}
        className={`network-canvas relative w-full overflow-hidden select-none ${mobileList ? 'hidden' : ''}`}
        style={{
          height: 'calc(100vh - 176px)',
          cursor: isPanning ? 'grabbing' : 'grab',
          touchAction: 'none',
          userSelect: 'none',
          WebkitUserSelect: 'none',
        }}
        onMouseDown={(e) => {
          if (e.button === 0) e.preventDefault();
        }}
        onDragStart={(e) => e.preventDefault()}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={e => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) handlePointerUp(e);
        }}
        onLostPointerCapture={e => { if (e.target === e.currentTarget) handlePointerUp(e); }}
        onClick={() => {
          if (!didDragRef.current) {
            setSelectedId(null);
          }
        }}
        onWheel={handleWheel}
      >
        <svg
          ref={svgRef}
          width={layout.width}
          height={layout.height}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          overflow="visible"
          className="select-none"
          style={{
            width: layout.width,
            height: layout.height,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: '0 0',
            transition: isPanning ? 'none' : 'transform 0.1s ease-out',
          }}
        >
          {/* Background glow gradients */}
          <defs>
            <radialGradient id="hub-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#3b82f6" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="repeater-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx={layout.hubPos.x} cy={layout.hubPos.y} r="160" fill="url(#hub-glow)" />

          {/* Repeater glows */}
          {layout.nodes
            .filter((n) => n.isRepeaterNode)
            .map((n) => (
              <circle
                key={`glow-${n.device.id}`}
                cx={n.x}
                cy={n.y}
                r="95"
                fill="url(#repeater-glow)"
                style={{
                  opacity: highlight.isActive && !highlight.visibleNodeIds.has(n.device.id) ? 0.15 : 1,
                  transition: 'opacity 0.2s ease',
                }}
                pointerEvents="none"
              />
            ))}

          {/* Repeater client group frames */}
          {layout.repeaterGroups.map((group) => {
            const groupHighlighted =
              !highlight.isActive || highlight.highlightedGroupRepeaterIds.has(group.repeaterId);
            return (
              <g
                key={`group-${group.repeaterId}`}
                style={{
                  opacity: groupHighlighted ? 1 : 0.2,
                  transition: 'opacity 0.2s ease',
                }}
                pointerEvents="none"
              >
                <rect
                  x={group.x}
                  y={group.y}
                  width={group.width}
                  height={group.height}
                  rx={16}
                  fill="rgba(139, 92, 246, 0.04)"
                  stroke="rgba(139, 92, 246, 0.35)"
                  strokeWidth={1.25}
                  strokeDasharray="6 4"
                />
                <text
                  x={group.x + 14}
                  y={group.y + 19}
                  fill="#c4b5fd"
                  fontSize={11}
                  fontWeight={600}
                  className="select-none"
                >
                  via {group.repeaterName} ({group.clientCount})
                </text>
              </g>
            );
          })}

          {/* ISP → Freebox flow line */}
          <FlowLine
            x1={layout.ispPos.x + ISP_HALF_WIDTH}
            y1={layout.ispPos.y}
            x2={layout.hubPos.x - HUB_HALF_WIDTH}
            y2={layout.hubPos.y}
            isWifi={false}
            active={status?.state === 'up'}
            index={9999}
            dimmed={highlight.isActive && !highlight.visibleEdgeIds.has('isp->hub')}
          />

          {/* Topology edges (Freebox → Devices/Repeaters and Repeaters → Clients) */}
          {layout.edges.map((edge, i) => (
            <FlowLine
              key={edge.id}
              x1={edge.from.x}
              y1={edge.from.y}
              x2={edge.to.x}
              y2={edge.to.y}
              pathD={edge.pathD}
              isWifi={edge.isWifi}
              active={edge.active}
              index={i}
              dimmed={highlight.isActive && !highlight.visibleEdgeIds.has(edge.id)}
            />
          ))}

          {/* ISP node */}
          <IspNode
            x={layout.ispPos.x}
            y={layout.ispPos.y}
            dimmed={highlight.isActive && !highlight.visibleNodeIds.has('isp')}
          />

          {/* Freebox hub */}
          <FreeboxHub
            x={layout.hubPos.x}
            y={layout.hubPos.y}
            modelName={modelName}
            model={capabilities?.model || 'unknown'}
            connectionStatus={status}
            dimmed={highlight.isActive && !highlight.visibleNodeIds.has('hub')}
          />

          {/* Device & Repeater nodes */}
          {layout.nodes.map((node) => {
            const isHighlighted =
              highlight.isActive && highlight.highlightedNodeIds.has(node.device.id);
            const isDimmed =
              highlight.isActive && !highlight.visibleNodeIds.has(node.device.id);
            const parentName = node.parentId !== 'hub' ? deviceNameById.get(node.parentId) : undefined;
            const agg = node.isRepeaterNode ? repeaterAggRatesById.get(node.device.id) : undefined;
            const rateDown = maxRate(node.device.rateDown, agg?.down ?? null);
            const rateUp = maxRate(node.device.rateUp, agg?.up ?? null);
            return (
              <DeviceNode
                key={node.device.id}
                node={node}
                parentName={parentName}
                rateDown={rateDown}
                rateUp={rateUp}
                missingRate={missingRateReason({ rateDown, rateUp, switchPort: node.device.switchPort }, ports)}
                portName={ports.find((p) => p.id === node.device.switchPort)?.name}
                isHighlighted={isHighlighted}
                isDimmed={isDimmed}
                isSelected={selectedId === node.device.id}
                didDragRef={didDragRef}
                onHover={setHoveredId}
                onSelect={node.device.isRepeater ? openDevice : handleToggleSelect}
              />
            );
          })}
        </svg>

        {/* Zoom controls (bottom-right, above legend) */}
        <div
          className="absolute bottom-2 right-2 md:bottom-4 md:right-4 flex md:flex-col items-center gap-1 bg-[#121212]/90 backdrop-blur-sm border border-gray-800 rounded-xl p-1.5 z-20"
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={() => zoomAtCenter(clampZoom(zoom + ZOOM_STEP))}
            className="p-2 hover:bg-gray-700 rounded-lg transition-colors text-gray-400 hover:text-white"
            title="Zoom +"
          >
            <ZoomIn size={16} />
          </button>
          <span className="text-[10px] text-gray-500 font-mono tabular-nums w-10 text-center">
            {zoomPercent}%
          </span>
          <button
            onClick={() => zoomAtCenter(clampZoom(zoom - ZOOM_STEP))}
            className="p-2 hover:bg-gray-700 rounded-lg transition-colors text-gray-400 hover:text-white"
            title="Zoom −"
          >
            <ZoomOut size={16} />
          </button>
          <div className="hidden md:block w-6 border-t border-gray-700 my-0.5" />
          <button
            onClick={() => fitToView(layout.width, layout.height)}
            className="p-2 hover:bg-gray-700 rounded-lg transition-colors text-gray-400 hover:text-white"
            title="Recentrer"
          >
            <Maximize size={16} />
          </button>
        </div>

        {/* Freebox ports and legend (bottom-left) */}
        <div
          className="absolute bottom-4 left-4 hidden md:flex flex-col items-start gap-2 z-20 pointer-events-none [&>*]:pointer-events-auto"
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          {ports.length > 0 && (
            <div ref={portsPanelRef} className="bg-[#121212]/90 backdrop-blur-sm border border-gray-800 rounded-xl px-4 py-3">
              <PortRates ports={ports} />
            </div>
          )}
          <div className="bg-[#121212]/90 backdrop-blur-sm border border-gray-800 rounded-xl px-4 py-3 flex items-center gap-5 text-[10px]">
            <div className="flex items-center gap-1.5">
              <span className="w-5 h-0.5 bg-blue-500 rounded-full inline-block" />
              <span className="text-gray-400">WiFi</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-5 h-0.5 bg-emerald-500 rounded-full inline-block" />
              <span className="text-gray-400">Ethernet</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-5 h-0.5 bg-gray-600 rounded-full inline-block" />
              <span className="text-gray-400">Hors-ligne</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-violet-500 inline-block" />
              <span className="text-gray-400">Répéteur</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-blue-500 inline-block animate-pulse" />
              <span className="text-gray-400">Flux actif</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
