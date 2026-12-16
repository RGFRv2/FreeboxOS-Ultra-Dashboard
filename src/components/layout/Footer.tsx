import React, { useMemo } from 'react';
import {
  Menu,
  X,
  Settings,
  Tv,
  Phone,
  BarChart2,
  Folder,
  Server,
  Power,
  LogOut,
  Home,
  Network,
  Github
} from 'lucide-react';
import { useCapabilitiesStore } from '../../stores/capabilitiesStore';
import { PROJECT_REPO_URL } from '../../utils/constants';

export type PageType = 'dashboard' | 'network' | 'tv' | 'phone' | 'files' | 'vms' | 'analytics' | 'settings';

interface FooterProps {
  currentPage?: PageType;
  onPageChange?: (page: PageType) => void;
  onReboot?: () => void;
  onLogout?: () => void;
}

// Internal pages (handled within the dashboard)
const allTabs: { id: PageType; label: string; icon: React.ElementType }[] = [
  { id: 'dashboard', label: 'Accueil', icon: Home },
  { id: 'network', label: 'Réseau', icon: Network },
  { id: 'tv', label: 'Télévision', icon: Tv },
  { id: 'phone', label: 'Téléphone', icon: Phone },
  { id: 'files', label: 'Fichiers', icon: Folder },
  { id: 'vms', label: 'VMs', icon: Server },
  { id: 'analytics', label: 'Analytique', icon: BarChart2 },
  { id: 'settings', label: 'Paramètres', icon: Settings }
];

export const Footer: React.FC<FooterProps> = ({
  currentPage = 'dashboard',
  onPageChange,
  onReboot,
  onLogout
}) => {
  const { capabilities } = useCapabilitiesStore();

  // Filter tabs based on capabilities
  // Only hide VMs tab for models that explicitly don't support VMs (Pop, Revolution)
  // Show VMs tab by default if capabilities not yet loaded
  const visibleTabs = useMemo(() => {
    return allTabs.filter(tab => {
      // Hide VMs tab only if we know the model doesn't support VMs
      if (tab.id === 'vms' && capabilities?.vmSupport === 'none') {
        return false;
      }
      return true;
    });
  }, [capabilities?.vmSupport]);

  const menu = React.useRef<HTMLDialogElement>(null);
  const primary = ['dashboard', 'network', 'analytics', 'settings'];
  const handleTabClick = (tabId: PageType) => {
    menu.current?.close();
    if (window.innerWidth < 768) window.scrollTo(0, 0);
    onPageChange?.(tabId);
  };

  return (
    <footer className="fixed bottom-0 left-0 right-0 bg-[#0a0a0a]/90 backdrop-blur-md border-t border-gray-800 p-1.5 md:p-3 z-50 mobile-nav">
      <nav className="grid grid-cols-5 gap-1 md:hidden" aria-label="Navigation mobile">
        {visibleTabs.filter(tab => primary.includes(tab.id)).map(({ id, icon: Icon, label }) => (
          <button key={id} onClick={() => handleTabClick(id)} aria-current={currentPage === id ? 'page' : undefined}
            className={`flex flex-col items-center gap-1 rounded-lg py-2 text-[10px] ${currentPage === id ? 'bg-blue-500/15 text-blue-300' : 'text-gray-400'}`}>
            <Icon size={19} />{id === 'analytics' ? 'Stats' : id === 'settings' ? 'Réglages' : label}
          </button>
        ))}
        <button onClick={() => menu.current?.showModal()} aria-haspopup="dialog"
          className={`flex flex-col items-center gap-1 rounded-lg py-2 text-[10px] ${primary.includes(currentPage) ? 'text-gray-400' : 'bg-blue-500/15 text-blue-300'}`}>
          <Menu size={19} />Menu
        </button>
      </nav>
      <dialog ref={menu} aria-label="Menu" className="m-auto w-[min(24rem,92vw)] rounded-2xl bg-[#151515] p-4 text-gray-200 backdrop:bg-black/70">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Menu</h2>
          <button className="p-3" aria-label="Fermer" onClick={() => menu.current?.close()}><X size={18} /></button>
        </div>
        <div className="grid grid-cols-2 gap-2 text-sm">
          {visibleTabs.filter(tab => !primary.includes(tab.id)).map(({ id, icon: Icon, label }) => (
            <button key={id} className="flex items-center gap-2 rounded-xl bg-gray-800 px-3 py-4" onClick={() => handleTabClick(id)}>
              <Icon size={18} />{label}
            </button>
          ))}
        </div>
        <div className="mt-4 border-t border-gray-800 pt-2 text-sm">
          <button className="flex w-full items-center gap-3 p-3" onClick={() => { menu.current?.close(); onLogout?.(); }}>
            <LogOut size={18} />Déconnexion
          </button>
          <button className="flex w-full items-center gap-3 p-3 text-red-300" onClick={() => { menu.current?.close(); onReboot?.(); }}>
            <Power size={18} />Redémarrer la Freebox
          </button>
        </div>
      </dialog>
      <div className="hidden md:flex items-center justify-between max-w-[1920px] mx-auto px-2">
        {/* Navigation tabs */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {visibleTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = currentPage === tab.id;

            return (
              <button
                key={tab.id}
                onClick={() => handleTabClick(tab.id)}
                className={`flex items-center gap-3 px-4 py-3 rounded-lg border transition-all ${
                  isActive
                    ? 'bg-gray-800 border-gray-600 text-white'
                    : 'bg-[#151515] border-transparent text-gray-400 hover:bg-[#202020] hover:text-gray-200'
                }`}
              >
                <Icon size={18} />
                <span className="text-sm font-medium whitespace-nowrap">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 pl-4">
          <a
            href={PROJECT_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            title={`Projet sur GitHub (version ${__APP_VERSION__})`}
            className="flex items-center gap-2 px-3 py-2 bg-[#1a1a1a] hover:bg-gray-800 text-gray-400 hover:text-gray-200 rounded-lg border border-gray-700 transition-colors"
          >
            <Github size={18} />
            <span className="hidden lg:inline text-xs font-mono">v{__APP_VERSION__}</span>
          </a>
          <button
            onClick={onReboot}
            className="flex items-center gap-2 px-4 py-2 bg-[#1a1a1a] hover:bg-red-900/20 text-gray-300 hover:text-red-400 rounded-lg border border-gray-700 transition-colors"
          >
            <Power size={18} />
            <span className="hidden sm:inline text-sm font-medium">Reboot</span>
          </button>
          <button
            onClick={onLogout}
            className="flex items-center gap-2 px-4 py-2 bg-[#1a1a1a] hover:bg-gray-800 text-gray-300 rounded-lg border border-gray-700 transition-colors"
          >
            <LogOut size={18} />
            <span className="hidden sm:inline text-sm font-medium">Déconnexion</span>
          </button>
        </div>
      </div>
    </footer>
  );
};