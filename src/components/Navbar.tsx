import React, { useState } from 'react';
import { ComicArchiveProLogo } from './ComicArchiveProLogo';
import { 
  BookOpen, 
  Boxes, 
  BarChart3, 
  FileSpreadsheet, 
  Database, 
  PlusCircle, 
  Camera, 
  Search, 
  Cloud, 
  Trash2, 
  Sun, 
  Moon, 
  Trophy, 
  ShoppingCart, 
  Server,
  MoreVertical,
  RefreshCw,
  WifiOff,
  TrendingUp,
  Palette,
  X,
  Vote,
  ShieldCheck,
  LogIn,
  UserCheck
} from 'lucide-react';

interface NavbarProps {
  activeTab: 'catalog' | 'boxes' | 'challenge' | 'stats' | 'sheets' | 'database' | 'shopping';
  setActiveTab: (tab: 'catalog' | 'boxes' | 'challenge' | 'stats' | 'sheets' | 'database' | 'shopping') => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onOpenAddModal: () => void;
  onOpenScanModal: () => void;
  onOpenDriveModal: () => void;
  onOpenValuationModal?: () => void;
  onOpenStyleStudioModal?: () => void;
  onOpenCommandPalette?: () => void;
  onOpenDataManagementModal?: () => void;
  onOpenCommunityVoting?: () => void;
  onOpenAdminPortal?: () => void;
  onOpenAuthModal?: () => void;
  isAuthenticated?: boolean;
  userDisplayName?: string;
  userAvatarUrl?: string | null;
  totalComicsCount: number;
  totalThicknessUnits?: number;
  fullRunsCount?: number;
  totalRunsCount?: number;
  wishlistCount?: number;
  onNavigateToStats?: () => void;
  onOpenServerSettings?: () => void;
  connectionState?: 'online' | 'offline' | 'syncing';
  pendingSyncCount?: number;
  onSyncNow?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  searchQuery,
  setSearchQuery,
  darkMode,
  onToggleDarkMode,
  onOpenAddModal,
  onOpenScanModal,
  onOpenDriveModal,
  onOpenValuationModal,
  onOpenStyleStudioModal,
  onOpenCommandPalette,
  onOpenDataManagementModal,
  onOpenCommunityVoting,
  onOpenAdminPortal,
  onOpenAuthModal,
  isAuthenticated = false,
  userDisplayName,
  userAvatarUrl,
  totalComicsCount,
  totalThicknessUnits,
  fullRunsCount,
  totalRunsCount,
  wishlistCount,
  onNavigateToStats,
  onOpenServerSettings,
  connectionState = 'online',
  pendingSyncCount = 0,
  onSyncNow,
}) => {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [localSearch, setLocalSearch] = useState(searchQuery);
  const [isMobileScreen, setIsMobileScreen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const mql = window.matchMedia('(max-width: 639px)');
    const handler = (e: MediaQueryListEvent) => setIsMobileScreen(e.matches);
    setIsMobileScreen(mql.matches);
    mql.addEventListener('change', handler);
    return () => mql.removeEventListener('change', handler);
  }, []);

  // Keep local search input synchronized if search query changes externally
  React.useEffect(() => {
    setLocalSearch(searchQuery);
  }, [searchQuery]);

  // Debounce downstream collection search query propagation by 275ms (250–300ms window)
  React.useEffect(() => {
    if (localSearch === searchQuery) return;
    const timer = setTimeout(() => {
      React.startTransition(() => {
        setSearchQuery(localSearch);
      });
    }, 275);
    return () => clearTimeout(timer);
  }, [localSearch, searchQuery, setSearchQuery]);

  const handleClear = () => {
    setLocalSearch('');
    React.startTransition(() => {
      setSearchQuery('');
    });
  };

  return (
    <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 sticky top-0 z-40 shadow-xs transition-colors safe-top">
      <div className="vault-container px-3 sm:px-6 lg:px-8 2xl:px-10 4xl:px-12">
        <div className="flex items-center justify-between h-16 gap-2 sm:gap-4">
          
          {/* Logo & Branding */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <ComicArchiveProLogo className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 shadow-sm" />
            <div className="shrink-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <h1 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white leading-none tracking-tight whitespace-nowrap">
                  Comic Archive Pro
                </h1>
                <button
                  type="button"
                  onClick={onOpenServerSettings}
                  title="Open Sync & Server Connection Hub"
                  className={`inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 text-[10px] font-bold border rounded-md cursor-pointer transition-colors shrink-0 ${
                    connectionState === 'syncing'
                      ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/60'
                      : connectionState === 'offline'
                      ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/60'
                      : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                  }`}
                >
                  {connectionState === 'syncing' ? (
                    <>
                      <RefreshCw className="w-2.5 h-2.5 animate-spin text-blue-500" />
                      <span className="hidden sm:inline">Syncing{pendingSyncCount > 0 ? ` (${pendingSyncCount})` : '...'}</span>
                      {pendingSyncCount > 0 && (
                        <span className="sm:hidden text-[9px] font-black bg-blue-200 dark:bg-blue-900 px-1 rounded-full">
                          {pendingSyncCount}
                        </span>
                      )}
                    </>
                  ) : connectionState === 'offline' ? (
                    <>
                      <WifiOff className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400" />
                      <span className="hidden sm:inline">
                        Offline{pendingSyncCount > 0 ? ` • ${pendingSyncCount} Pending` : ' Ready'}
                      </span>
                      {pendingSyncCount > 0 && (
                        <span className="sm:hidden text-[9px] font-black bg-amber-200 dark:bg-amber-900 px-1 rounded-full">
                          {pendingSyncCount}
                        </span>
                      )}
                    </>
                  ) : (
                    <>
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                      <span className="hidden sm:inline">
                        {pendingSyncCount > 0 ? `PC Connected (${pendingSyncCount} Pending)` : 'PC Synced'}
                      </span>
                    </>
                  )}
                </button>
                {pendingSyncCount > 0 && onSyncNow && connectionState !== 'syncing' && (
                  <button
                    type="button"
                    onClick={onSyncNow}
                    title={`Sync ${pendingSyncCount} pending offline change(s) with PC now`}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold bg-indigo-600 hover:bg-indigo-500 text-white rounded-md cursor-pointer transition-all active:scale-95 shrink-0"
                  >
                    <RefreshCw className="w-2.5 h-2.5" />
                    <span className="hidden sm:inline">Sync Now</span>
                  </button>
                )}
              </div>
              <p className="hidden sm:block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-medium whitespace-nowrap">
                Configurable Storage Box & Collection Manager
              </p>
            </div>
          </div>

          {/* Search Bar */}
          <div className="flex flex-1 min-w-0 max-w-xl 2xl:max-w-2xl 3xl:max-w-3xl 4xl:max-w-4xl mx-1.5 sm:mx-2 lg:mx-4">
            <div className="relative w-full">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
              <input
                type="text"
                placeholder={isMobileScreen ? 'Search collection...' : 'Search title, writer, artist, publisher, issue #...'}
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    handleClear();
                  } else if (e.key === 'Enter') {
                    React.startTransition(() => {
                      setSearchQuery(localSearch);
                    });
                  }
                }}
                className="w-full pl-9 pr-16 py-1.5 bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 rounded-md text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-300 dark:focus:ring-slate-600 focus:bg-white dark:focus:bg-slate-800 transition-all"
              />
              {localSearch ? (
                <button
                  type="button"
                  onClick={handleClear}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer flex items-center gap-1 px-1 py-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-700/50 transition-colors"
                  title="Clear search"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                  <span className="text-[11px] font-medium">Clear</span>
                </button>
              ) : onOpenCommandPalette ? (
                <button
                  type="button"
                  onClick={onOpenCommandPalette}
                  data-testid="navbar-command-palette-hint"
                  className="hidden sm:inline-flex items-center gap-0.5 absolute right-2 top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700/80 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-slate-500 dark:text-slate-300 hover:text-indigo-700 dark:hover:text-indigo-200 text-[10px] font-mono font-bold border border-slate-300/70 dark:border-slate-600 transition-colors cursor-pointer"
                  title="Open Vault Command Palette (Ctrl+K)"
                  aria-label="Open Command Palette"
                >
                  <span>Ctrl</span>
                  <span>K</span>
                </button>
              ) : null}
            </div>
          </div>

          {/* Quick Action Buttons */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Market Values Updater */}
            {onOpenValuationModal && (
              <button
                onClick={onOpenValuationModal}
                className="hidden md:flex items-center justify-center p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 text-xs font-semibold shadow-xs transition-all active:scale-95 cursor-pointer shrink-0"
                title="Update Estimated Market Values & Configure Periodic Price Refreshes"
                aria-label="Market Values"
              >
                <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span className="sr-only">Market Values</span>
              </button>
            )}

            {/* Drive Covers */}
            <button
              onClick={onOpenDriveModal}
              className="hidden md:flex items-center justify-center p-2 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-blue-800 dark:text-blue-300 text-xs font-semibold shadow-xs transition-all active:scale-95 cursor-pointer shrink-0"
              title="Sync Google Drive Comic Covers folder & NoImage.webp"
              aria-label="Drive Covers"
            >
              <Cloud className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span className="sr-only">Drive Covers</span>
            </button>

            {/* Cover Scanner & Cropper */}
            <button
              onClick={onOpenScanModal}
              className="hidden md:flex items-center justify-center p-2 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white text-xs font-medium shadow-xs transition-all active:scale-95 cursor-pointer shrink-0"
              title="Scan & Perspective-Crop Comic Cover with Local OCR"
              aria-label="Cover Scanner"
            >
              <Camera className="w-4 h-4" />
              <span className="sr-only">Cover Scanner</span>
            </button>

            {/* Add Comic */}
            <button
              onClick={onOpenAddModal}
              className="hidden md:flex items-center justify-center p-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-semibold text-xs shadow-xs transition-all active:scale-95 cursor-pointer shrink-0"
              title="Add New Comic Manually"
              aria-label="Add Comic"
            >
              <PlusCircle className="w-4 h-4" />
              <span className="sr-only">Add Comic</span>
            </button>

            {/* Style & FX Studio Button */}
            {onOpenStyleStudioModal && (
              <button
                onClick={onOpenStyleStudioModal}
                className="hidden md:flex items-center justify-center p-2 rounded-lg bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 hover:bg-purple-100 dark:hover:bg-purple-900/50 text-purple-800 dark:text-purple-300 text-xs font-semibold shadow-xs transition-all active:scale-95 cursor-pointer shrink-0"
                title="Open Comic Style & Motion FX Studio (Swap UI Themes, 3D Tilt & Holofoil Shaders)"
                aria-label="Style Studio"
              >
                <Palette className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                <span className="sr-only">Style Studio</span>
              </button>
            )}

            {/* Theme Toggle Button */}
            <button
              onClick={onToggleDarkMode}
              className="hidden md:flex p-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-amber-400 border border-slate-200 dark:border-slate-700 font-semibold text-xs shadow-xs transition-all active:scale-95 items-center justify-center cursor-pointer shrink-0"
              title={darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
              aria-label="Toggle dark mode"
            >
              {darkMode ? (
                <Sun className="w-4 h-4 text-amber-400 fill-amber-400/20" />
              ) : (
                <Moon className="w-4 h-4 text-slate-700" />
              )}
              <span className="sr-only">
                {darkMode ? 'Light' : 'Dark'}
              </span>
            </button>

            {/* Manage Data (desktop / tablet) */}
            {onOpenDataManagementModal && (
              <button
                onClick={onOpenDataManagementModal}
                className="hidden md:flex items-center justify-center p-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-800 dark:text-rose-300 text-xs font-semibold shadow-xs transition-all active:scale-95 cursor-pointer shrink-0"
                title="Manage collection data, remove double-imports, or clear data"
                aria-label="Manage Data"
              >
                <Trash2 className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                <span className="sr-only">Manage Data</span>
              </button>
            )}

            {/* Server Settings (desktop) */}
            {onOpenServerSettings && (
              <button
                onClick={onOpenServerSettings}
                className="hidden lg:flex items-center justify-center p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-indigo-800 dark:text-indigo-300 text-xs font-semibold shadow-xs transition-all active:scale-95 cursor-pointer shrink-0"
                title="Configure Backend Server Host (WiFi / Cloud)"
                aria-label="Server Settings"
              >
                <Server className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span className="sr-only">Server Settings</span>
              </button>
            )}

            {/* Community Voting (desktop) */}
            {onOpenCommunityVoting && (
              <button
                onClick={onOpenCommunityVoting}
                className="hidden md:flex items-center justify-center p-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-300 text-xs font-semibold shadow-xs transition-all active:scale-95 cursor-pointer shrink-0"
                title="Community Proposals & Cover Voting"
                aria-label="Community Voting"
              >
                <Vote className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span className="sr-only">Community Voting</span>
              </button>
            )}

            {/* Admin Moderation Portal (desktop) */}
            {onOpenAdminPortal && (
              <button
                onClick={onOpenAdminPortal}
                className="hidden lg:flex items-center justify-center p-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-800 dark:text-rose-300 text-xs font-semibold shadow-xs transition-all active:scale-95 cursor-pointer shrink-0"
                title="Creator Admin Moderation Portal"
                aria-label="Admin Portal"
              >
                <ShieldCheck className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                <span className="sr-only">Admin Portal</span>
              </button>
            )}

            {/* Account / Sign In Button (desktop) */}
            {onOpenAuthModal && (
              <button
                type="button"
                onClick={onOpenAuthModal}
                data-testid="navbar-auth-btn"
                className={
                  isAuthenticated
                    ? 'hidden md:flex items-center justify-center p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 text-xs font-semibold shadow-xs transition-all active:scale-95 cursor-pointer shrink-0'
                    : 'hidden md:flex items-center justify-center p-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white border border-indigo-500 text-xs font-semibold shadow-xs transition-all active:scale-95 cursor-pointer shrink-0'
                }
                title={
                  isAuthenticated
                    ? `Account & Cloud Sync (${userDisplayName || 'Signed In'})`
                    : 'Sign In with Google to save your collection permanently'
                }
                aria-label={isAuthenticated ? 'Account' : 'Sign In'}
              >
                {isAuthenticated ? (
                  userAvatarUrl ? (
                    <img
                      src={userAvatarUrl}
                      alt=""
                      className="w-4 h-4 rounded-full object-cover"
                    />
                  ) : (
                    <UserCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  )
                ) : (
                  <LogIn className="w-4 h-4" />
                )}
                <span className="sr-only">{isAuthenticated ? 'Account' : 'Sign In'}</span>
              </button>
            )}

            {/* Mobile More Options Menu */}
            <div className="relative md:hidden shrink-0">
              <button
                type="button"
                onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-xs shadow-xs transition-all active:scale-95 cursor-pointer flex items-center justify-center"
                title="More options"
                aria-label="More options"
              >
                <MoreVertical className="w-3.5 h-3.5" />
              </button>
              {isMobileMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setIsMobileMenuOpen(false)}
                  />
                  <div className="absolute right-0 mt-1.5 w-52 bg-white dark:bg-slate-800 rounded-lg shadow-lg border border-slate-200 dark:border-slate-700 py-1.5 z-50 animate-in fade-in zoom-in-95 duration-100 divide-y divide-slate-100 dark:divide-slate-700/60">
                    
                    {/* Account / Sign In */}
                    {onOpenAuthModal && (
                      <div className="py-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setIsMobileMenuOpen(false);
                            onOpenAuthModal();
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-left transition-colors cursor-pointer"
                        >
                          {isAuthenticated ? (
                            <>
                              <UserCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <span className="truncate">Account &amp; Cloud Sync</span>
                            </>
                          ) : (
                            <>
                              <LogIn className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                              <span>Sign In with Google</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}

                    {/* Comic Actions */}
                    <div className="py-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setIsMobileMenuOpen(false);
                          onOpenAddModal();
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/60 text-left transition-colors cursor-pointer"
                      >
                        <PlusCircle className="w-4 h-4 text-slate-600 dark:text-slate-400 shrink-0" />
                        <span>Add Comic</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsMobileMenuOpen(false);
                          onOpenScanModal();
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-indigo-700 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 text-left transition-colors cursor-pointer"
                      >
                        <Camera className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                        <span>Scan Covers</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsMobileMenuOpen(false);
                          onOpenDriveModal();
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 text-left transition-colors cursor-pointer"
                      >
                        <Cloud className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                        <span>Sync Covers</span>
                      </button>
                    </div>

                    {/* Tools */}
                    {(onOpenValuationModal || onOpenStyleStudioModal) && (
                      <div className="py-0.5">
                        {onOpenValuationModal && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsMobileMenuOpen(false);
                              onOpenValuationModal();
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-left transition-colors cursor-pointer"
                          >
                            <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>Market Values</span>
                          </button>
                        )}
                        {onOpenStyleStudioModal && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsMobileMenuOpen(false);
                              onOpenStyleStudioModal();
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-purple-700 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/50 text-left transition-colors cursor-pointer"
                          >
                            <Palette className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0" />
                            <span>Style Studio</span>
                          </button>
                        )}
                      </div>
                    )}

                    {/* System & Settings */}
                    <div className="py-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setIsMobileMenuOpen(false);
                          onToggleDarkMode();
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/50 text-left transition-colors cursor-pointer"
                      >
                        {darkMode ? (
                          <>
                            <Sun className="w-4 h-4 text-amber-500 fill-amber-500/20 shrink-0" />
                            <span>Switch to Light Mode</span>
                          </>
                        ) : (
                          <>
                            <Moon className="w-4 h-4 text-slate-700 shrink-0" />
                            <span>Switch to Dark Mode</span>
                          </>
                        )}
                      </button>
                      {onOpenDataManagementModal && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsMobileMenuOpen(false);
                            onOpenDataManagementModal();
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-left transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                          <span>Manage Collection</span>
                        </button>
                      )}
                      {onOpenServerSettings && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsMobileMenuOpen(false);
                            onOpenServerSettings();
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/50 text-left transition-colors cursor-pointer"
                        >
                          <Server className="w-4 h-4 text-indigo-500 shrink-0" />
                          <span>Server Settings</span>
                        </button>
                      )}
                      {onOpenCommunityVoting && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsMobileMenuOpen(false);
                            onOpenCommunityVoting();
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/50 text-left transition-colors cursor-pointer"
                        >
                          <Vote className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                          <span>Community Voting</span>
                        </button>
                      )}
                      {onOpenAdminPortal && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsMobileMenuOpen(false);
                            onOpenAdminPortal();
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-left transition-colors cursor-pointer"
                        >
                          <ShieldCheck className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                          <span>Admin Portal</span>
                        </button>
                      )}
                    </div>

                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center justify-between border-t border-slate-100 dark:border-slate-800 pt-2 pb-2 gap-2 sm:gap-4 min-w-0">
          <nav className="flex items-center gap-1 overflow-x-auto scrollbar-none min-w-0 py-0.5">
            <button
              onClick={() => setActiveTab('catalog')}
              className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 xl:px-3.5 py-1.5 rounded-md text-xs font-medium transition-all shrink-0 ${
                activeTab === 'catalog'
                  ? 'bg-slate-900 dark:bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <BookOpen className="w-4 h-4" />
              <span>Catalog<span className="hidden sm:inline lg:hidden xl:inline"> View</span></span>
            </button>

            <button
              onClick={() => setActiveTab('shopping')}
              className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 xl:px-3.5 py-1.5 rounded-md text-xs font-medium transition-all shrink-0 ${
                activeTab === 'shopping'
                  ? 'bg-rose-700 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-rose-600 dark:hover:text-rose-400'
              }`}
            >
              <ShoppingCart className="w-4 h-4 text-rose-500" />
              <span>Wishlist Hunter</span>
              {wishlistCount !== undefined && wishlistCount > 0 && (
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full font-black ${
                    activeTab === 'shopping'
                      ? 'bg-white text-rose-700'
                      : 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {wishlistCount}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveTab('boxes')}
              className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 xl:px-3.5 py-1.5 rounded-md text-xs font-medium transition-all shrink-0 ${
                activeTab === 'boxes'
                  ? 'bg-slate-900 dark:bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Boxes className="w-4 h-4" />
              <span>Storage Boxes</span>
            </button>

            <button
              onClick={() => setActiveTab('challenge')}
              className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 xl:px-3.5 py-1.5 rounded-md text-xs font-medium transition-all shrink-0 ${
                activeTab === 'challenge'
                  ? 'bg-slate-900 dark:bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Trophy className="w-4 h-4 text-amber-500" />
              <span>Reading Challenge</span>
            </button>

            <button
              onClick={() => setActiveTab('stats')}
              className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 xl:px-3.5 py-1.5 rounded-md text-xs font-medium transition-all shrink-0 ${
                activeTab === 'stats'
                  ? 'bg-slate-900 dark:bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <BarChart3 className="w-4 h-4" />
              <span>Archive Stats</span>
            </button>

            <button
              onClick={() => setActiveTab('sheets')}
              className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 xl:px-3.5 py-1.5 rounded-md text-xs font-medium transition-all shrink-0 ${
                activeTab === 'sheets'
                  ? 'bg-slate-900 dark:bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-500" />
              <span><span className="hidden sm:inline lg:hidden xl:inline">Google </span>Sheets Importer</span>
            </button>

            <button
              onClick={() => setActiveTab('database')}
              className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 xl:px-3.5 py-1.5 rounded-md text-xs font-medium transition-all shrink-0 ${
                activeTab === 'database'
                  ? 'bg-slate-900 dark:bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Database className="w-4 h-4 text-amber-500" />
              <span><span className="hidden sm:inline lg:hidden xl:inline">DB </span>Schema & Export</span>
            </button>
          </nav>

          {/* Quick Stats Pill */}
          <div className="hidden lg:flex items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400 font-medium shrink-0 pl-3 border-l border-slate-200 dark:border-slate-800">
            <div className="whitespace-nowrap">
              <span className="hidden xl:inline">Total </span>Titles: <span className="text-slate-900 dark:text-slate-100 font-bold">{totalComicsCount}</span>
            </div>
            {fullRunsCount !== undefined && totalRunsCount !== undefined && (
              <>
                <div className="text-slate-300 dark:text-slate-700">•</div>
                <button
                  type="button"
                  onClick={onNavigateToStats}
                  className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/50 font-bold text-xs transition-colors cursor-pointer shrink-0 whitespace-nowrap active:scale-95"
                  title={`${fullRunsCount} of ${totalRunsCount} series runs 100% complete (${totalRunsCount > 0 ? Math.round((fullRunsCount / totalRunsCount) * 100) : 0}%) — Click to view Series Run Completion tracking in Stats`}
                >
                  <Trophy className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>Runs<span className="hidden xl:inline">:</span></span>
                  <span className="text-amber-700 dark:text-amber-300 font-bold">
                    <strong>{fullRunsCount}</strong><span className="hidden xl:inline">/{totalRunsCount}</span>
                  </span>
                </button>
              </>
            )}
          </div>
        </div>

      </div>
    </header>
  );
};
