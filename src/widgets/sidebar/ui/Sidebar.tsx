import React from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '@/app/providers/AppContext';
import {
  LayoutDashboard,
  Timer,
  // DoorClosed,
  ShoppingBag,
  Users,
  Wallet,
  UserCheck,
  Settings,
} from 'lucide-react';

export default function Sidebar() {
  const {
    currentTab,
    userRole,
    sessions,
    products,
    isSidebarCollapsed,
  } = useApp();

  const overtimeCount = sessions.filter((s) => s.status === 'overtime').length;
  const activeCount = sessions.filter((s) => s.status === 'active').length;
  // const partialRoomsCount = rooms.filter((r) => r.status === 'partial').length;
  const lowStockCount = products.filter((p) => p.stock <= 10).length;

  const menuItems = [
    {
      id: 'dashboard',
      path: '/',
      label: "Boshqaruv paneli",
      icon: LayoutDashboard,
      badge: null,
    },
    {
      id: 'registration',
      path: '/registration',
      label: "Qabul va Seanslar",
      icon: Timer,
      badge: overtimeCount > 0 ? (
        <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-rose-500 text-white animate-pulse">
          {overtimeCount}
        </span>
      ) : activeCount > 0 ? (
        <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded-full bg-emerald-500/20 text-emerald-400">
          {activeCount}
        </span>
      ) : null,
    },
    /*
    {
      id: 'rooms',
      path: '/rooms',
      label: "Saunalar",
      icon: DoorClosed,
      badge: partialRoomsCount > 0 ? (
        <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-amber-500/20 text-amber-500 border border-amber-500/30">
          Joy bor
        </span>
      ) : null,
    },
    */
    {
      id: 'minibar',
      path: '/minibar',
      label: "Mini-Bar va Ombor",
      icon: ShoppingBag,
      badge: lowStockCount > 0 ? (
        <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded-full bg-red-500/20 text-red-400">
          !
        </span>
      ) : null,
    },
    {
      id: 'crm',
      path: '/crm',
      label: "Mijozlar bazasi (CRM)",
      icon: Users,
      badge: null,
    },
    {
      id: 'cashier',
      path: '/cashier',
      label: "Kassa va Xarajatlar",
      icon: Wallet,
      badge: null,
    },
    {
      id: 'staff',
      path: '/staff',
      label: "Xodimlar va Ish haqi",
      icon: UserCheck,
      badge: null,
    },
    {
      id: 'settings',
      path: '/settings',
      label: "Sozlamalar va Tariflar",
      icon: Settings,
      badge: userRole === 'super_admin' ? (
        <span className="text-[10px] text-purple-400 font-bold">PRO</span>
      ) : null,
    },
  ];

  return (
    <aside
      className={`shrink-0 hidden md:flex flex-col justify-between bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 transition-all duration-300 ease-in-out h-full overflow-y-auto select-none ${
        isSidebarCollapsed ? 'w-20 p-2.5' : 'w-64 p-4'
      }`}
    >
      <div className="space-y-4">
        {/* Navigation items */}
        <nav className="space-y-1">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentTab === item.id;
            return (
              <Link
                key={item.id}
                to={item.path}
                className={`group relative w-full flex items-center rounded-xl text-sm font-semibold transition-all ${
                  isSidebarCollapsed
                    ? 'justify-center p-3'
                    : 'justify-between px-3.5 py-2.5'
                } ${
                  isActive
                    ? 'bg-sky-500 text-white shadow-md shadow-sky-500/25 dark:bg-sky-600'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800/60'
                }`}
              >
                <div className={`flex items-center ${isSidebarCollapsed ? 'justify-center' : 'gap-3 min-w-0'}`}>
                  <Icon
                    className={`w-5 h-5 flex-shrink-0 ${
                      isActive ? 'text-white' : 'text-slate-400 dark:text-slate-500 group-hover:text-slate-700 dark:group-hover:text-slate-200'
                    }`}
                  />
                  {!isSidebarCollapsed && <span className="truncate">{item.label}</span>}
                </div>

                {!isSidebarCollapsed && item.badge}

                {/* Badge indicator in collapsed mode */}
                {isSidebarCollapsed && item.badge && (
                  <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-900"></span>
                )}

                {/* Floating tooltip in collapsed mode */}
                {isSidebarCollapsed && (
                  <div className="pointer-events-none absolute left-full ml-3 hidden group-hover:flex items-center px-2.5 py-1.5 bg-slate-900 text-white text-xs font-bold rounded-lg shadow-xl whitespace-nowrap z-50 animate-in fade-in duration-150">
                    {item.label}
                  </div>
                )}
              </Link>
            );
          })}
        </nav>
      </div>
    </aside>
  );
}
