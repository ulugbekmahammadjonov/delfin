import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp, useAuth } from '@/app/providers';
import {
  Moon,
  Sun,
  Volume2,
  VolumeX,
  ShieldCheck,
  UserCheck,
  AlertTriangle,
  PanelLeft,
  LogOut,
  X,
} from 'lucide-react';

export default function Header() {
  const {
    isDarkMode,
    toggleDarkMode,
    soundEnabled,
    toggleSound,
    userRole,
    setUserRole,
    setCurrentTab,
    sessions,
    isSidebarCollapsed,
    toggleSidebar,
  } = useApp();
  const { user, logout } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);

  const handleConfirmLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
    } finally {
      setIsLoggingOut(false);
      setIsLogoutModalOpen(false);
    }
  };

  const overtimeSessions = sessions.filter((s) => s.status === 'overtime');

  return (
    <header className="sticky top-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 shadow-sm px-4 lg:px-6 py-2.5 transition-colors">
      <div className="flex items-center justify-between gap-3">
        {/* Left: Brand info & live alert badge */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Sidebar Toggle Button */}
          <button
            onClick={toggleSidebar}
            className="p-2 rounded-xl text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title={isSidebarCollapsed ? "Sidebarni ochish" : "Sidebarni yopish"}
          >
            <PanelLeft className="w-5 h-5" />
          </button>

          <div
            onClick={() => setCurrentTab('dashboard')}
            className="flex items-center gap-2.5 cursor-pointer group select-none"
          >
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-cyan-600 via-sky-500 to-teal-400 flex items-center justify-center shadow-md shadow-sky-500/20 group-hover:scale-105 transition-transform">
              <span className="text-2xl leading-none">🐬</span>
            </div>
            <div className="hidden sm:block">
              <div className="flex items-center gap-1.5">
                <span className="font-extrabold text-lg tracking-tight bg-gradient-to-r from-cyan-600 via-sky-600 to-teal-500 dark:from-cyan-400 dark:to-teal-300 bg-clip-text text-transparent">
                  DELFIN
                </span>
                <span className="text-xs px-1.5 py-0.5 rounded font-semibold bg-sky-100 text-sky-700 dark:bg-sky-950/80 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                  CRM
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium -mt-0.5">
                Sauna & Basseyn
              </p>
            </div>
          </div>

          {/* Live Overtime Alert */}
          {overtimeSessions.length > 0 && (
            <div className="hidden md:flex items-center gap-2 ml-2 pl-3 border-l border-slate-200 dark:border-slate-800">
              <div
                onClick={() => setCurrentTab('registration')}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-700 dark:bg-rose-950/80 dark:text-rose-300 border border-rose-300 dark:border-rose-700 cursor-pointer animate-pulse-fast hover:scale-105 transition-transform"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>{overtimeSessions.length} ta vaqti o'tgan!</span>
              </div>
            </div>
          )}
        </div>

        {/* Right side controls */}
        <div className="flex items-center gap-2">
          {/* Sound Toggle */}
          <button
            onClick={toggleSound}
            className={`p-2 rounded-lg text-sm border transition-colors ${
              soundEnabled
                ? 'bg-sky-50 text-sky-600 border-sky-200 dark:bg-sky-950/50 dark:text-sky-400 dark:border-sky-800'
                : 'bg-slate-100 text-slate-400 border-slate-200 dark:bg-slate-800 dark:text-slate-500 dark:border-slate-700'
            }`}
            title={soundEnabled ? "Ovoz yoniq" : "Ovoz o'chiq"}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          {/* Dark / Light Toggle */}
          <button
            onClick={toggleDarkMode}
            className="p-2 rounded-lg text-sm bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors"
            title={isDarkMode ? "Kunduzgi rejim" : "Tungi rejim"}
          >
            {isDarkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-600" />}
          </button>

          {/* Role Switcher Pill (only Super Admin can preview Kassir mode; Kassir is locked) */}
          <div className="flex items-center gap-1.5 pl-1">
            <button
              type="button"
              disabled={user?.role !== 'super_admin'}
              onClick={() => {
                if (user?.role === 'super_admin') {
                  setUserRole(userRole === 'super_admin' ? 'admin' : 'super_admin');
                }
              }}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-all ${
                userRole === 'super_admin'
                  ? 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
              } ${user?.role !== 'super_admin' ? 'cursor-default opacity-90' : 'cursor-pointer'}`}
              title={
                user?.role === 'super_admin'
                  ? "Ko'rish rejimini o'zgartirish (Super Admin / Kassir)"
                  : 'Kassir (Admin) — huquq cheklangan'
              }
            >
              {userRole === 'super_admin' ? (
                <>
                  <ShieldCheck className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                  <span className="hidden md:inline font-semibold">
                    {user?.fullName || user?.username
                      ? `${user.fullName || user.username} (Super Admin)`
                      : 'Super Admin'}
                  </span>
                </>
              ) : (
                <>
                  <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="hidden md:inline font-semibold">
                    {user?.fullName || user?.username
                      ? `${user.fullName || user.username} (Kassir)`
                      : 'Kassir'}
                  </span>
                </>
              )}
            </button>

            {/* Logout Button */}
            <button
              onClick={() => setIsLogoutModalOpen(true)}
              disabled={isLoggingOut}
              className="p-2 rounded-lg text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 dark:bg-rose-950/50 dark:hover:bg-rose-900/60 dark:text-rose-400 dark:border-rose-800 transition-colors disabled:opacity-50"
              title="Tizimdan chiqish (Logout)"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {isLogoutModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150"
            onClick={() => !isLoggingOut && setIsLogoutModalOpen(false)}
          >
            <div
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-sm overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2.5">
                  <span className="p-2 rounded-xl bg-rose-500/10 text-rose-500">
                    <LogOut className="w-5 h-5" />
                  </span>
                  <h2 className="font-bold text-base text-slate-900 dark:text-white">
                    Tizimdan chiqish
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={isLoggingOut}
                  onClick={() => setIsLogoutModalOpen(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 disabled:opacity-50"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 space-y-5">
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Rostdan ham tizimdan chiqishni xohlaysizmi? Qayta kirish uchun login va parol kiritishingiz kerak bo'ladi.
                </p>

                <div className="flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    disabled={isLoggingOut}
                    onClick={() => setIsLogoutModalOpen(false)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors disabled:opacity-50"
                  >
                    Bekor qilish
                  </button>
                  <button
                    type="button"
                    disabled={isLoggingOut}
                    onClick={handleConfirmLogout}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white shadow-sm transition-colors disabled:opacity-50 inline-flex items-center gap-1.5"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{isLoggingOut ? 'Chiqilmoqda...' : 'Ha, chiqish'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </header>
  );
}
