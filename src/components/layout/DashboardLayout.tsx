import React, { Suspense, lazy, useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { ROLE_NAV_CONFIG, ROLE_DEFAULT_PATHS } from '../../types/dashboard';
import { Link, NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { getAvatarUrl } from '../../services/api';
import {
  LayoutDashboard,
  User,
  Users,
  UserCheck,
  Activity,
  Stethoscope,
  FlaskConical,
  FileText,
  ShieldCheck,
  LogOut,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  CreditCard,
  Pill,
  AlertTriangle,
  AlertCircle,
  CalendarCheck,
  CalendarDays,
  CalendarPlus,
  Megaphone,
  PanelLeft,
  PanelLeftClose,
  BarChart3,
  Coins,
  Lock,
  X
} from 'lucide-react';
import { ChangePasswordModal } from '../auth/ChangePasswordModal';
import { AccountInfoView } from '../../modules/patient/AccountInfoView';
import { UserProfilePill } from '../common/UserProfilePill';
import { NotificationDropdown } from './NotificationDropdown';
import { useChristmasTheme } from '../../hooks/useChristmasTheme';
import {
  ChristmasHeaderLights,
  ChristmasSidebarScene,
  ChristmasSnowflakeIcon,
} from '../christmas/ChristmasDecor';

const Snowfall = lazy(() => import('../christmas/Snowfall'));

interface DashboardLayoutProps {
  children?: React.ReactNode;
}

export const DashboardLayout: React.FC<DashboardLayoutProps> = ({ children }) => {
  const { user, currentRole, logout, can } = useAuth();
  const { isChristmas, snowEnabled, userSnowPref, toggleTheme, toggleSnow } = useChristmasTheme();
  const [isSidebarOpen, setIsSidebarOpen] = useState(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth >= 1024;
    }
    return true;
  });
  const [isRoleDropdownOpen, setIsRoleDropdownOpen] = useState(false);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  // Inactivity timer for auto-collapsing sidebar
  const inactivityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isHoveringSidebarRef = useRef<boolean>(false);

  const clearInactivityTimer = useCallback(() => {
    if (inactivityTimerRef.current) {
      clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = null;
    }
  }, []);

  const resetInactivityTimer = useCallback(() => {
    clearInactivityTimer();
    inactivityTimerRef.current = setTimeout(() => {
      setIsSidebarOpen(false);
    }, 3000);
  }, [clearInactivityTimer]);

  // Close profile modal automatically when navigating to another route
  useEffect(() => {
    setIsProfileOpen(false);
  }, [location.pathname]);

  // Initial load & route change: on mobile automatically close sidebar; on desktop handle countdown
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setIsSidebarOpen(false);
      clearInactivityTimer();
    } else if (isSidebarOpen && !isHoveringSidebarRef.current) {
      resetInactivityTimer();
    }
    return () => {
      clearInactivityTimer();
    };
  }, [location.pathname, isSidebarOpen, resetInactivityTimer, clearInactivityTimer]);

  // Scroll direction detection for bottom navigator compact mode
  const [isBottomNavCompact, setIsBottomNavCompact] = useState(false);
  const lastScrollYRef = useRef(0);

  useEffect(() => {
    if (typeof window === 'undefined' || currentRole !== 'PATIENT') return;

    let ticking = false;

    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          const currentScrollY = window.scrollY || document.documentElement.scrollTop || 0;
          const diff = currentScrollY - lastScrollYRef.current;

          // When scrolled down significantly and past top margin
          if (diff > 12 && currentScrollY > 50) {
            setIsBottomNavCompact(true);
          } else if (diff < -8 || currentScrollY <= 30) {
            // When scrolled up or back at top
            setIsBottomNavCompact(false);
          }

          lastScrollYRef.current = currentScrollY;
          ticking = false;
        });
        ticking = true;
      };
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [currentRole]);

  const rawNavGroups = ROLE_NAV_CONFIG[currentRole] || ROLE_NAV_CONFIG.DOCTOR;
  const navGroups = rawNavGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.requiredPermission || can(item.requiredPermission)),
    }))
    .filter((group) => group.items.length > 0);

  const getIconComponent = (iconName: string) => {
    switch (iconName) {
      case 'CalendarDays':
        return CalendarDays;
      case 'CalendarCheck':
        return CalendarCheck;
      case 'CalendarPlus':
        return CalendarPlus;
      case 'Megaphone':
        return Megaphone;
      case 'UserCheck':
        return UserCheck;
      case 'Users':
        return Users;
      case 'Activity':
        return Activity;
      case 'CreditCard':
        return CreditCard;
      case 'FileText':
        return FileText;
      case 'Stethoscope':
        return Stethoscope;
      case 'Pill':
        return Pill;
      case 'FlaskConical':
        return FlaskConical;
      case 'AlertTriangle':
        return AlertTriangle;
      case 'AlertCircle':
        return AlertCircle;
      case 'ShieldCheck':
        return ShieldCheck;
      case 'Sparkles':
        return Sparkles;
      case 'BarChart3':
        return BarChart3;
      case 'Coins':
        return Coins;
      case 'LayoutDashboard':
      default:
        return LayoutDashboard;
    }
  };

  return (
    <div
      data-theme={isChristmas ? 'christmas' : undefined}
      className="min-h-screen bg-slate-100/80 flex flex-col font-sans antialiased"
    >
      {snowEnabled && (
        <Suspense fallback={null}>
          <Snowfall count={60} />
        </Suspense>
      )}

      {/* Main Header / Topbar */}
      <header
        data-xmas="header"
        className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-xs"
      >
        <div className="px-4 sm:px-6 py-3 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            {/* Sidebar Toggle Button (Desktop & Mobile) */}
            <button
              onClick={() => {
                setIsSidebarOpen((prev) => {
                  const next = !prev;
                  if (next) {
                    resetInactivityTimer();
                  } else {
                    clearInactivityTimer();
                  }
                  return next;
                });
              }}
              className="p-2 text-slate-600 hover:text-blue-900 hover:bg-slate-100 rounded-xl transition-all border border-slate-200/80 cursor-pointer bg-white"
            >
              {isSidebarOpen ? <PanelLeftClose className="w-5 h-5 text-slate-700" /> : <PanelLeft className="w-5 h-5 text-blue-700" />}
            </button>

            <Link 
              to={currentRole === 'PATIENT' ? '/' : (ROLE_DEFAULT_PATHS[currentRole] || '/bac-si/danh-sach-kham')} 
              className="flex items-center space-x-3 group"
            >
              <div className="w-10 h-10 rounded-full bg-white border border-slate-200 p-1 flex items-center justify-center shadow-xs group-hover:border-blue-600 transition-colors shrink-0">
                <img src="/images/logo.png" alt="Logo 4AM" className="w-full h-full object-contain" />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-black text-xs sm:text-sm text-blue-950 uppercase tracking-tight truncate">
                  {currentRole === 'PATIENT' ? (
                    <>
                      <span className="sm:hidden">Cổng Bệnh Nhân</span>
                      <span className="hidden sm:inline">CỔNG THÔNG TIN BỆNH NHÂN (PATIENT PORTAL)</span>
                    </>
                  ) : (
                    <>
                      <span className="sm:hidden">Khám Ngoại Tim Mạch</span>
                      <span className="hidden sm:inline">NỀN TẢNG KHÁM NGOẠI TIM MẠCH</span>
                    </>
                  )}
                </span>
                <span className="text-[10px] text-slate-500 font-semibold whitespace-nowrap hidden sm:block">
                  Phòng khám tim mạch 4Am
                </span>
              </div>
            </Link>
          </div>

          {/* Right Topbar Action & Profile */}
          <div className="flex items-center space-x-2 sm:space-x-3">
            <div className="flex items-center gap-1.5">
              {isChristmas && (
                <button
                  type="button"
                  onClick={toggleSnow}
                  title={userSnowPref ? 'Tắt tuyết rơi' : 'Bật tuyết rơi'}
                  aria-label={userSnowPref ? 'Tắt hiệu ứng tuyết rơi' : 'Bật hiệu ứng tuyết rơi'}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer flex items-center gap-1 ${
                    userSnowPref
                      ? 'bg-[#F0F5F2] text-[#0F3D2B] border-[#0F3D2B]/25 hover:bg-[#E2EDE7]'
                      : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <ChristmasSnowflakeIcon className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">{userSnowPref ? 'Tắt tuyết' : 'Bật tuyết'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={toggleTheme}
                title={isChristmas ? 'Tắt giao diện Giáng sinh' : 'Bật giao diện Giáng sinh'}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                  isChristmas
                    ? 'bg-[#C62839] text-white border-[#A81F30] hover:bg-[#A81F30]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span className="hidden sm:inline">{isChristmas ? 'Noel: Bật' : 'Noel: Tắt'}</span>
                <span className="sm:hidden">Noel</span>
              </button>
            </div>

            <NotificationDropdown />

            {/* User Profile Card */}
            <div className="relative" data-xmas="user-chip">
              <UserProfilePill
                user={user}
                isOpen={isRoleDropdownOpen}
                onClick={() => setIsRoleDropdownOpen(!isRoleDropdownOpen)}
              />

              {/* Dropdown Menu */}
              {isRoleDropdownOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-white rounded-2xl shadow-2xl border border-slate-200 py-2 z-50 animate-in fade-in zoom-in-95 duration-150">
                  <div className="px-4 py-2 border-b border-slate-100 bg-slate-50/60">
                    <p className="text-xs font-extrabold text-slate-800">{user?.name}</p>
                    <p className="text-[11px] text-slate-500">{user?.email}</p>
                    {user?.department && (
                      <p className="text-[10px] text-blue-700 font-bold mt-0.5">{user.department}</p>
                    )}
                  </div>

                  <div className="border-t border-slate-100 pt-1 mt-1">
                    <button
                      onClick={() => {
                        setIsRoleDropdownOpen(false);
                        setIsProfileOpen(true);
                      }}
                      className="w-full px-4 py-2 text-left text-xs font-bold text-slate-700 hover:bg-slate-100 flex items-center space-x-2 cursor-pointer border-none bg-transparent"
                    >
                      <User className="w-3.5 h-3.5 text-slate-500" />
                      <span>Hồ sơ của tôi</span>
                    </button>
                    <button
                      onClick={() => {
                        setIsRoleDropdownOpen(false);
                        setIsChangePasswordOpen(true);
                      }}
                      className="w-full px-4 py-2 text-left text-xs font-bold text-slate-700 hover:bg-slate-100 flex items-center space-x-2 cursor-pointer border-none bg-transparent"
                    >
                      <Lock className="w-3.5 h-3.5 text-slate-500" />
                      <span>Đổi mật khẩu</span>
                    </button>
                    <button
                      onClick={() => {
                        logout();
                        setIsRoleDropdownOpen(false);
                        navigate('/login', { replace: true });
                      }}
                      className="w-full px-4 py-2 text-left text-xs font-bold text-rose-600 hover:bg-rose-50 flex items-center space-x-2 cursor-pointer border-none bg-transparent"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Đăng xuất</span>
                    </button>
                  </div>
                </div>
              )}

              <ChangePasswordModal
                isOpen={isChangePasswordOpen}
                onClose={() => setIsChangePasswordOpen(false)}
              />
            </div>
          </div>
        </div>
        {isChristmas && <ChristmasHeaderLights />}
      </header>

      {/* Mobile Backdrop Overlay */}
      {isSidebarOpen && (
        <div
          onClick={() => setIsSidebarOpen(false)}
          className="fixed inset-0 bg-slate-900/20 backdrop-blur-xs z-10 lg:hidden"
        />
      )}

      {/* Main Screen Container with Flush Left Sidebar */}
      <div className="flex-1 flex w-full relative">
        {/* Floating Arrow Tab on Left Edge when sidebar is collapsed (Desktop Only) */}
        {!isSidebarOpen && (
          <button
            onClick={() => {
              setIsSidebarOpen(true);
              resetInactivityTimer();
            }}
            onMouseEnter={() => {
              isHoveringSidebarRef.current = true;
              setIsSidebarOpen(true);
              resetInactivityTimer();
            }}
            title="Mở menu điều hướng (Hover hoặc Click)"
            className="hidden lg:flex fixed left-0 top-1/2 -translate-y-1/2 z-30 items-center justify-center w-6 sm:w-7 h-14 bg-white hover:bg-blue-600 text-slate-400 hover:text-white border border-l-0 border-slate-200/90 hover:border-blue-600 shadow-md hover:shadow-lg rounded-r-xl transition-all cursor-pointer group"
          >
            <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
          </button>
        )}

        {/* Sidebar Sticky & Flush Left - Liquid Glass Rail */}
        <aside
          onMouseEnter={() => {
            isHoveringSidebarRef.current = true;
            setIsSidebarOpen(true);
            resetInactivityTimer();
          }}
          onMouseMove={() => {
            isHoveringSidebarRef.current = true;
            if (!isSidebarOpen) {
              setIsSidebarOpen(true);
            }
            resetInactivityTimer();
          }}
          onMouseLeave={() => {
            isHoveringSidebarRef.current = false;
            resetInactivityTimer();
          }}
          onClick={() => {
            resetInactivityTimer();
          }}
          className={`fixed lg:sticky top-[78px] left-0 z-20 h-[calc(100vh-78px)] transition-all duration-300 ease-in-out shrink-0 overflow-y-auto overflow-x-hidden ${
            isSidebarOpen
              ? 'w-72 translate-x-0 p-3'
              : 'w-0 p-0 border-r-0 -translate-x-full lg:translate-x-0'
          }`}
        >
          {/* Light Liquid Glass Rail Container Card */}
          <div
            data-xmas="sidebar"
            className="relative h-full rounded-3xl bg-white/80 backdrop-blur-2xl border border-white/80 shadow-[0_20px_50px_rgba(15,23,42,0.08),inset_0_1px_2px_rgba(255,255,255,0.9)] p-3 flex flex-col justify-between text-slate-800 overflow-hidden"
          >
            {/* Ambient Soft Glow Spheres */}
            <div className="absolute -top-10 -right-10 w-40 h-40 rounded-full bg-blue-400/20 blur-2xl pointer-events-none" />
            <div className="absolute bottom-10 -left-10 w-40 h-40 rounded-full bg-indigo-400/15 blur-2xl pointer-events-none" />

            <div className="space-y-4 relative z-10">
              {/* Header inside Sidebar with quick collapse button */}
              <div
                data-xmas="sidebar-divider"
                className="flex items-center justify-between pb-3 border-b border-slate-200/60"
              >
                <div className="flex items-center space-x-2.5">
                  <div className="w-7 h-7 rounded-xl bg-white border border-slate-200/80 flex items-center justify-center shadow-2xs shrink-0">
                    <Sparkles className="w-3.5 h-3.5 text-blue-600 animate-pulse" />
                  </div>
                  <span
                    data-xmas="sidebar-title"
                    className="text-xs font-black uppercase text-slate-800 tracking-wide"
                  >
                    Menu điều hướng
                  </span>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsSidebarOpen(false);
                    clearInactivityTimer();
                  }}
                  title="Thu gọn menu"
                  className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-white/80 rounded-xl transition-all cursor-pointer border border-transparent hover:border-slate-200 bg-transparent flex items-center justify-center"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>

              {/* Categorized Tab Groups inside Sidebar */}
              <div className="space-y-4">
                {navGroups.map((group, gIdx) => (
                  <div key={gIdx} className="space-y-2">
                    <div
                      data-xmas="sidebar-group"
                      className="px-2 text-[10px] font-black uppercase text-slate-400 tracking-wider flex items-center justify-between"
                    >
                      <span>{group.groupName}</span>
                    </div>

                    {group.items.map((item) => {
                      const Icon = getIconComponent(item.iconName);

                      return (
                        <NavLink
                          key={item.id}
                          to={item.path}
                          title={item.label}
                          data-xmas="nav-item"
                          className={({ isActive }) =>
                            `group relative flex items-center w-full justify-between px-3 py-2.5 rounded-2xl text-xs text-left transition-all duration-200 cursor-pointer ${
                              isActive
                                ? 'xmas-nav-active bg-white text-blue-950 font-bold shadow-[0_10px_25px_-5px_rgba(59,130,246,0.25)] border border-blue-200/80 scale-[1.02]'
                                : 'bg-white/40 hover:bg-white/80 text-slate-700 hover:text-blue-900 font-semibold border border-white/60 hover:border-blue-200/60 hover:scale-[1.01] hover:translate-x-0.5 shadow-2xs'
                            }`
                          }
                        >
                          {({ isActive }) => (
                            <>
                              <div className="flex items-center space-x-2.5 min-w-0 flex-1 relative z-10">
                                <div
                                  data-xmas="nav-icon"
                                  className={`p-1.5 rounded-xl transition-colors shrink-0 ${
                                    isActive
                                      ? 'bg-blue-600 text-white shadow-2xs'
                                      : 'bg-white/80 text-slate-500 group-hover:bg-blue-50 group-hover:text-blue-600 border border-slate-200/50'
                                  }`}
                                >
                                  <Icon className="w-4 h-4 shrink-0" />
                                </div>
                                <span
                                  data-xmas="nav-label"
                                  className="text-xs font-bold leading-snug tracking-tight text-slate-800 group-hover:text-blue-900 transition-colors"
                                >
                                  {item.label}
                                </span>
                              </div>

                              {item.badge && (
                                <span
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 whitespace-nowrap ml-1.5 relative z-10 ${
                                    isActive
                                      ? 'bg-blue-100 text-blue-800 border border-blue-200'
                                      : 'bg-blue-50 text-blue-700 border border-blue-200/60'
                                  }`}
                                >
                                  {item.badge}
                                </span>
                              )}
                            </>
                          )}
                        </NavLink>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            {isChristmas && <ChristmasSidebarScene />}
          </div>
        </aside>

        {/* Content Outlet */}
        <main className={`flex-1 p-3 sm:p-5 lg:p-6 overflow-x-hidden min-w-0 transition-all duration-300 ${!isSidebarOpen ? 'pl-3 sm:pl-8 lg:pl-12' : ''} ${currentRole === 'PATIENT' ? 'pb-24 lg:pb-6' : ''}`}>
          {children || <Outlet />}
        </main>
      </div>

      {/* Floating Mobile Bottom Navigation Bar for PATIENT role (Facebook / iOS Floating Dock style) */}
      {currentRole === 'PATIENT' && (
        <div className={`fixed z-40 mx-auto lg:hidden transition-all duration-300 ease-out ${
          isBottomNavCompact
            ? 'bottom-2.5 inset-x-8 max-w-[285px]'
            : 'bottom-3 inset-x-3 sm:bottom-4 sm:inset-x-6 max-w-md'
        }`}>
          <nav className={`backdrop-blur-2xl border transition-all duration-300 flex items-center justify-between ${
            isBottomNavCompact
              ? 'bg-white/80 border-white/60 shadow-[0_8px_24px_rgba(15,23,42,0.12),inset_0_1px_1px_rgba(255,255,255,0.8)] rounded-full px-1.5 py-1'
              : 'bg-white/95 border-white/80 shadow-[0_12px_36px_rgba(15,23,42,0.16),0_2px_6px_rgba(15,23,42,0.06),inset_0_1px_1px_rgba(255,255,255,0.9)] rounded-[26px] px-2 py-1.5'
          }`}>
            <NavLink
              to="/benh-nhan/ho-so"
              onClick={() => setIsProfileOpen(false)}
              className={({ isActive }) =>
                `group relative flex-1 flex flex-col items-center justify-center rounded-2xl transition-all duration-200 active:scale-90 ${
                  isBottomNavCompact ? 'py-0.5 px-0.5' : 'py-1 px-1'
                } ${
                  isActive ? 'text-blue-600 font-extrabold' : 'text-slate-500 hover:text-slate-800 font-medium'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <div
                    className={`rounded-xl transition-all duration-200 ${
                      isBottomNavCompact ? 'p-1' : 'p-1.5'
                    } ${
                      isActive ? 'bg-blue-600 text-white shadow-sm shadow-blue-500/30 -translate-y-0.5' : 'bg-transparent text-slate-500 group-hover:text-slate-800'
                    }`}
                  >
                    <User className={`${isBottomNavCompact ? "w-3.5 h-3.5" : "w-4 h-4"} transition-all`} />
                  </div>
                  <span className={`text-[10px] tracking-tight transition-all duration-200 overflow-hidden ${
                    isBottomNavCompact
                      ? 'max-h-0 opacity-0 -mt-0.5 pointer-events-none'
                      : 'max-h-4 opacity-100 mt-0.5'
                  } ${isActive ? 'text-blue-700 font-black' : 'text-slate-500'}`}>
                    Hồ sơ
                  </span>
                  {isActive && !isBottomNavCompact && (
                    <span className="w-1 h-1 rounded-full bg-blue-600 mt-0.5 animate-pulse" />
                  )}
                </>
              )}
            </NavLink>

            {/* Tạm ẩn tab Bệnh án (Hồ sơ Y tế & Tiền sử) trên bottom nav mobile
            <NavLink
              to="/benh-nhan/ho-so-y-te"
              onClick={() => setIsProfileOpen(false)}
              className={({ isActive }) =>
                `group relative flex-1 flex flex-col items-center justify-center rounded-2xl transition-all duration-200 active:scale-90 ${
                  isBottomNavCompact ? 'py-0.5 px-0.5' : 'py-1 px-1'
                } ${
                  isActive ? 'text-blue-600 font-extrabold' : 'text-slate-500 hover:text-slate-800 font-medium'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <div
                    className={`rounded-xl transition-all duration-200 ${
                      isBottomNavCompact ? 'p-1' : 'p-1.5'
                    } ${
                      isActive ? 'bg-blue-600 text-white shadow-sm shadow-blue-500/30 -translate-y-0.5' : 'bg-transparent text-slate-500 group-hover:text-slate-800'
                    }`}
                  >
                    <FileText className={`${isBottomNavCompact ? "w-3.5 h-3.5" : "w-4 h-4"} transition-all`} />
                  </div>
                  <span className={`text-[10px] tracking-tight transition-all duration-200 overflow-hidden ${
                    isBottomNavCompact
                      ? 'max-h-0 opacity-0 -mt-0.5 pointer-events-none'
                      : 'max-h-4 opacity-100 mt-0.5'
                  } ${isActive ? 'text-blue-700 font-black' : 'text-slate-500'}`}>
                    Bệnh án
                  </span>
                  {isActive && !isBottomNavCompact && (
                    <span className="w-1 h-1 rounded-full bg-blue-600 mt-0.5 animate-pulse" />
                  )}
                </>
              )}
            </NavLink>
            */}

            {/* Tạm ẩn tab Khai báo trên bottom nav mobile
            <NavLink
              to="/benh-nhan/trieu-chung"
              onClick={() => setIsProfileOpen(false)}
              className={({ isActive }) =>
                `group relative flex-1 flex flex-col items-center justify-center rounded-2xl transition-all duration-200 active:scale-90 ${
                  isBottomNavCompact ? 'py-0.5 px-0.5' : 'py-1 px-1'
                } ${
                  isActive ? 'text-blue-600 font-extrabold' : 'text-slate-500 hover:text-slate-800 font-medium'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <div
                    className={`rounded-xl transition-all duration-200 ${
                      isBottomNavCompact ? 'p-1' : 'p-1.5'
                    } ${
                      isActive ? 'bg-blue-600 text-white shadow-sm shadow-blue-500/30 -translate-y-0.5' : 'bg-transparent text-slate-500 group-hover:text-slate-800'
                    }`}
                  >
                    <Activity className={`${isBottomNavCompact ? "w-3.5 h-3.5" : "w-4 h-4"} transition-all`} />
                  </div>
                  <span className={`text-[10px] tracking-tight transition-all duration-200 overflow-hidden ${
                    isBottomNavCompact
                      ? 'max-h-0 opacity-0 -mt-0.5 pointer-events-none'
                      : 'max-h-4 opacity-100 mt-0.5'
                  } ${isActive ? 'text-blue-700 font-black' : 'text-slate-500'}`}>
                    Khai báo
                  </span>
                  {isActive && !isBottomNavCompact && (
                    <span className="w-1 h-1 rounded-full bg-blue-600 mt-0.5 animate-pulse" />
                  )}
                </>
              )}
            </NavLink>
            */}

            <NavLink
              to="/benh-nhan/lich-hen"
              onClick={() => setIsProfileOpen(false)}
              className={({ isActive }) =>
                `group relative flex-1 flex flex-col items-center justify-center rounded-2xl transition-all duration-200 active:scale-90 ${
                  isBottomNavCompact ? 'py-0.5 px-0.5' : 'py-1 px-1'
                } ${
                  isActive ? 'text-blue-600 font-extrabold' : 'text-slate-500 hover:text-slate-800 font-medium'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <div
                    className={`rounded-xl transition-all duration-200 ${
                      isBottomNavCompact ? 'p-1' : 'p-1.5'
                    } ${
                      isActive ? 'bg-blue-600 text-white shadow-sm shadow-blue-500/30 -translate-y-0.5' : 'bg-transparent text-slate-500 group-hover:text-slate-800'
                    }`}
                  >
                    <CalendarDays className={`${isBottomNavCompact ? "w-3.5 h-3.5" : "w-4 h-4"} transition-all`} />
                  </div>
                  <span className={`text-[10px] tracking-tight transition-all duration-200 overflow-hidden ${
                    isBottomNavCompact
                      ? 'max-h-0 opacity-0 -mt-0.5 pointer-events-none'
                      : 'max-h-4 opacity-100 mt-0.5'
                  } ${isActive ? 'text-blue-700 font-black' : 'text-slate-500'}`}>
                    Lịch khám
                  </span>
                  {isActive && !isBottomNavCompact && (
                    <span className="w-1 h-1 rounded-full bg-blue-600 mt-0.5 animate-pulse" />
                  )}
                </>
              )}
            </NavLink>

            <button
              type="button"
              onClick={() => setIsProfileOpen(true)}
              className={`group relative flex-1 flex flex-col items-center justify-center rounded-2xl transition-all duration-200 active:scale-90 text-slate-500 hover:text-slate-800 font-medium cursor-pointer border-none bg-transparent ${
                isBottomNavCompact ? 'py-0.5 px-0.5' : 'py-1 px-1'
              }`}
            >
              <div className={`rounded-xl bg-transparent text-slate-500 group-hover:text-slate-800 transition-all ${
                isBottomNavCompact ? 'p-1' : 'p-1.5'
              }`}
              >
                <UserCheck className={`${isBottomNavCompact ? "w-3.5 h-3.5" : "w-4 h-4"} transition-all`} />
              </div>
              <span className={`text-[10px] tracking-tight text-slate-500 transition-all duration-200 overflow-hidden ${
                isBottomNavCompact
                  ? 'max-h-0 opacity-0 -mt-0.5 pointer-events-none'
                  : 'max-h-4 opacity-100 mt-0.5'
              }`}>
                Tài khoản
              </span>
            </button>
          </nav>
        </div>
      )}

      {isProfileOpen && (
        <div
          onClick={() => setIsProfileOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-md p-3 sm:p-5 animate-in fade-in duration-200"
        >
          {/* Ambient Liquid Glow Orbs */}
          <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
            <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-blue-500/20 rounded-full blur-3xl animate-pulse" />
            <div className="absolute bottom-1/3 right-1/3 w-80 h-80 bg-indigo-500/20 rounded-full blur-3xl animate-pulse" />
          </div>

          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-card relative z-10 w-full max-w-2xl max-h-[88vh] flex flex-col p-4 sm:p-6 shadow-2xl overflow-hidden"
          >
            <button
              onClick={() => setIsProfileOpen(false)}
              className="absolute top-4 right-4 z-20 p-2 bg-slate-100/80 hover:bg-slate-200/90 backdrop-blur-md rounded-full transition-all border border-white/80 text-slate-500 hover:text-slate-900 cursor-pointer shadow-xs active:scale-95"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="overflow-y-auto custom-scrollbar pr-1.5 space-y-4 max-h-[calc(88vh-2.5rem)] pb-2">
              <AccountInfoView />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
