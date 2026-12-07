"use client";

import * as React from "react";
import Image from "next/image";
import nextDynamic from "next/dynamic";
import {UserAvatar} from "@/components/ui/user-avatar";
const ProfilePhotoDialog=nextDynamic(()=>import("@/components/profile/profile-photo-dialog").then(module=>module.ProfilePhotoDialog));
import { useRouter } from "next/navigation";
import {
  Search,
  Bell,
  Menu,
  User,
  LogOut,
  ChevronDown,
  CheckCircle2,
  Check,
  FolderCheck,
  IndianRupee,
  AlertCircle,
  Sparkles,
  Sun,
  Moon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { AuthUser } from "@/types";
import {notificationHref} from '@/lib/navigation/record-links';
import {toggleTheme as toggleApplicationTheme} from '@/lib/utils/theme';

export interface NotificationData {
  ownerName?:string|null;dueAt?:string|null;
  id: string;
  type: string;
  title: string;
  message: string;
  entityType?: string | null;
  entityId?: string | null;
  actionUrl?: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface HeaderProps {
  title?: string;
  user?: AuthUser | null;
  unreadNotificationsCount?: number;
  onOpenMobileMenu?: () => void;
  onOpenCommandPalette?: () => void;
}

export function Header({
  title = "Evolix OS",
  user,
  unreadNotificationsCount: initialUnreadCount = 0,
  onOpenMobileMenu,
  onOpenCommandPalette,
}: HeaderProps) {
  const router = useRouter();
  const [profileOpen,setProfileOpen]=React.useState(false),[avatarUrl,setAvatarUrl]=React.useState<string|null>(user?.avatarUrl||null);
  const profileTrigger=React.useRef<HTMLButtonElement>(null);
  React.useEffect(()=>setAvatarUrl(user?.avatarUrl||null),[user?.avatarUrl]);
  const [isUserMenuOpen, setIsUserMenuOpen] = React.useState(false);
  const [notificationFilter,setNotificationFilter]=React.useState('ALL');
  const [isNotificationsOpen, setIsNotificationsOpen] = React.useState(false);
  const [notifications, setNotifications] = React.useState<NotificationData[]>([]);
  const visibleNotifications=notifications.filter(n=>notificationFilter==='ALL'||notificationFilter==='ASSIGNED'&&['TASK_ASSIGNED','TASK_DUE','TASK_OVERDUE','CLIENT_ASSIGNED','PROJECT_ASSIGNED'].includes(n.type)||notificationFilter==='APPROVAL'&&['TASK_SUBMITTED','TASK_DECLINED','CHANGE_REQUEST_CREATED'].includes(n.type)||notificationFilter==='SYSTEM'&&!['TASK_ASSIGNED','TASK_DUE','TASK_OVERDUE','CLIENT_ASSIGNED','PROJECT_ASSIGNED','TASK_SUBMITTED','TASK_DECLINED','CHANGE_REQUEST_CREATED'].includes(n.type));
  const [unreadCount, setUnreadCount] = React.useState(initialUnreadCount);
  const [isLoadingNotifications, setIsLoadingNotifications] = React.useState(false);
  const [notificationError,setNotificationError]=React.useState<string|null>(null);
  const [browserNotifState, setBrowserNotifState] = React.useState<string>("default");
  const lastNotifiedIdsRef = React.useRef<Set<string>>(new Set());
  const [isDarkMode, setIsDarkMode] = React.useState(false);

  const dropdownRef = React.useRef<HTMLDivElement>(null);
  const notifDropdownRef = React.useRef<HTMLDivElement>(null);

  // Initialize Theme & Browser Notification permission on Mount
  React.useEffect(() => {
    try {
      const isDark = document.documentElement.classList.contains("dark");
      setIsDarkMode(isDark);
      if (typeof window !== "undefined" && "Notification" in window) {
        setBrowserNotifState(Notification.permission);
      }
      if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
        navigator.serviceWorker.register("/sw.js").catch(() => {});
      }
    } catch (e) {
      console.error(e);
    }
  }, []);

  const handleEnableBrowserAlerts = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    try {
      const perm = await Notification.requestPermission();
      setBrowserNotifState(perm);
      if (perm === "granted") {
        new Notification("Evolix OS CRM Alerts Enabled", {
          body: "New CRM notifications can appear while the application is open.",
          icon: "/evolix-logo.png",
        });
      }
    } catch (e) {
      console.error("Notification permission error:", e);
    }
  };

  React.useEffect(()=>{
    const update=()=>setIsDarkMode(document.documentElement.classList.contains('dark'));
    window.addEventListener('evolix:theme',update);
    return()=>window.removeEventListener('evolix:theme',update);
  },[]);
  const toggleTheme=()=>toggleApplicationTheme();

  // Fetch notifications
  const fetchNotifications = React.useCallback(async (isInitial = false) => {
    // Skip polling if the browser tab is hidden/minimized
    if (!isInitial && typeof document !== "undefined" && document.visibilityState === "hidden") {
      return;
    }

    try {
      if (isInitial) setIsLoadingNotifications(true);
      setNotificationError(null);
      const res = await fetch("/api/notifications",{cache:"no-store"});
      if(!res.ok)throw new Error("Could not load notifications. Retry to refresh them.");
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          const list: NotificationData[] = json.data.notifications || [];
          setNotifications(list);
          setUnreadCount(json.data.unreadCount || 0);

          if (
            !isInitial &&
            typeof window !== "undefined" &&
            "Notification" in window &&
            Notification.permission === "granted"
          ) {
            for (const n of list.slice(0, 3)) {
              if (!n.isRead && !lastNotifiedIdsRef.current.has(n.id)) {
                lastNotifiedIdsRef.current.add(n.id);
                try {
                  new Notification(n.title, {
                    body: n.message.slice(0, 140),
                    icon: "/evolix-logo.png",
                  });
                } catch {}
              }
            }
          } else {
            for (const n of list) lastNotifiedIdsRef.current.add(n.id);
          }
        }
      }
    } catch (err) {
      setNotificationError(err instanceof Error?err.message:"Could not load notifications.");
    } finally {
      if (isInitial) setIsLoadingNotifications(false);
    }
  }, []);

  React.useEffect(() => {
    fetchNotifications(true);
    // Poll every 60s when active
    const interval = setInterval(() => fetchNotifications(false), 60000);

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        fetchNotifications(false);
      }
    };
    const onRefreshEvent = () => {
      fetchNotifications(false);
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("evolix:notifications:refresh", onRefreshEvent);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("evolix:notifications:refresh", onRefreshEvent);
    };
  }, [fetchNotifications]);

  React.useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsUserMenuOpen(false);
      }
      if (notifDropdownRef.current && !notifDropdownRef.current.contains(e.target as Node)) {
        setIsNotificationsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      window.location.href = "/login";
    } catch (error) {
      console.error("Logout error:", error);
    }
  };

  const handleMarkAsRead = async (id: string) => {
    try {
      const res = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationId: id }),
      });
      if (!res.ok) throw new Error("Notification request failed.");
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          const list: NotificationData[] = json.data.notifications || [];
          setNotifications(list);
          setUnreadCount(json.data.unreadCount || 0);
          for (const n of list) lastNotifiedIdsRef.current.add(n.id);
        }
      }
    } catch (err) {
      setNotificationError("Could not mark the notification read. Retry the action.");
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      const res = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAll: true }),
      });
      if (!res.ok) throw new Error("Notification request failed.");
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          const list: NotificationData[] = json.data.notifications || [];
          setNotifications(list);
          setUnreadCount(json.data.unreadCount || 0);
          for (const n of list) lastNotifiedIdsRef.current.add(n.id);
        }
      }
    } catch (err) {
      setNotificationError("Could not mark notifications read. Retry the action.");
    }
  };

  const renderNotificationIcon = (type: string) => {
    switch (type) {
      case "LEAD_CONVERTED":
      case "SYSTEM":
        return <Sparkles className="h-4 w-4 text-amber-500" />;
      case "PROJECT_COMPLETED":
        return <FolderCheck className="h-4 w-4 text-emerald-500" />;
      case "PAYMENT_RECEIVED":
        return <IndianRupee className="h-4 w-4 text-teal-600" />;
      case "TASK_ASSIGNED":
        return <CheckCircle2 className="h-4 w-4 text-indigo-500" />;
      case "ATTENDANCE_UPDATED":
        return <AlertCircle className="h-4 w-4 text-orange-600" />;
      default:
        return <AlertCircle className="h-4 w-4 text-blue-500" />;
    }
  };

  return (
    <header data-surface="header" className="sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b border-[#ede8df] dark:border-stone-800 bg-[#faf9f5]/85 dark:bg-[#0c0a09]/85 px-4 sm:px-8 backdrop-blur-md transition-colors select-none">
      <div className="flex items-center space-x-3">
        {/* Mobile Hamburger Button */}
        {onOpenMobileMenu && (
          <button
            onClick={onOpenMobileMenu}
            className="w-9 h-9 rounded-full flex items-center justify-center text-stone-600 dark:text-stone-300 hover:bg-[#f5f2eb] dark:hover:bg-stone-800 lg:hidden transition-colors"
            title="Open Menu"
            aria-label="Open Menu"
          >
            <Menu className="h-5 w-5" />
          </button>
        )}
        <Image data-brand-target src="/logo.jpg" alt="Evolix Studio" width={36} height={36} unoptimized className="h-9 w-9 rounded-xl lg:hidden"/><h2 className="hidden text-base font-extrabold tracking-tight text-stone-900 dark:text-white sm:block">{title}</h2>
      </div>

      <div className="flex items-center space-x-2 sm:space-x-4">
        {/* Dark Charcoal Command Search Pill */}
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="relative flex items-center justify-center md:justify-between w-10 md:w-64 lg:w-80 h-10 px-2 md:px-4 rounded-full bg-[#1c1917] hover:bg-[#292524] text-stone-300 dark:bg-[#171412] dark:hover:bg-stone-800 border border-stone-800 shadow-sm transition-all duration-200 group cursor-pointer focus:outline-none focus:ring-2 focus:ring-orange-500/40"
          title="Search commands and records (⌘K / Ctrl+K)"
          aria-label="Search commands and records"
        >
          <div className="flex items-center space-x-2.5 truncate">
            <Search className="h-4 w-4 text-stone-400 group-hover:text-stone-200 transition-colors shrink-0" />
            <span className="hidden md:block text-xs text-stone-400 group-hover:text-stone-200 truncate">
              Search commands (⌘K)...
            </span>
          </div>
          <kbd className="hidden md:inline-flex items-center text-[10px] font-mono bg-stone-800 text-stone-400 px-1.5 py-0.5 rounded border border-stone-700 shrink-0">
            ⌘K
          </kbd>
        </button>

        {/* LIGHT / DARK THEME TOGGLE */}
        <button
          onClick={toggleTheme}
          className="w-10 h-10 rounded-full flex items-center justify-center text-stone-600 dark:text-stone-300 bg-[#f4f1ea] dark:bg-stone-800 hover:bg-[#ffedd5] hover:text-[#9a3412] dark:hover:bg-stone-700 dark:hover:text-orange-300 transition-colors"
          title={isDarkMode ? "Switch to Light Mode" : "Switch to Night Mode"}
          aria-label={isDarkMode ? "Switch to Light Mode" : "Switch to Night Mode"}
        >
          {isDarkMode ? (
            <Sun className="h-4 w-4 text-amber-400" />
          ) : (
            <Moon className="h-4 w-4 text-stone-600" />
          )}
        </button>

        {/* Notifications button & Dropdown */}
        <div className="relative" ref={notifDropdownRef}>
          <button
            onClick={() => {
              setIsNotificationsOpen(!isNotificationsOpen);
              if (!isNotificationsOpen) fetchNotifications();
            }}
            className="w-10 h-10 rounded-full flex items-center justify-center text-stone-600 dark:text-stone-300 bg-[#f4f1ea] dark:bg-stone-800 hover:bg-[#ffedd5] hover:text-[#9a3412] dark:hover:bg-stone-700 dark:hover:text-orange-300 transition-colors relative"
            title="Notifications"
            aria-label="Notifications"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-gradient-to-r from-orange-500 to-amber-500 text-[9px] font-bold text-white shadow-sm shadow-orange-500/40 animate-pulse">
                {unreadCount}
              </span>
            )}
          </button>

          {isNotificationsOpen && (
            <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] sm:w-96 rounded-3xl border border-[#ede8df] dark:border-stone-800 bg-white dark:bg-[#171412] p-4 shadow-2xl z-50 animate-fade-in">
              <div className="flex items-center justify-between border-b border-[#ede8df] dark:border-stone-800 pb-3 px-1">
                <div className="flex items-center space-x-2">
                  <h3 className="text-xs font-bold text-stone-900 dark:text-white">Notifications</h3>
                  {unreadCount > 0 && (
                    <Badge variant="orange" className="text-[10px] px-1.5 py-0.5">
                      {unreadCount} new
                    </Badge>
                  )}
                </div>
                <div className="flex items-center space-x-2">
                  {typeof window !== "undefined" && "Notification" in window && browserNotifState !== "granted" && (
                    <button
                      onClick={handleEnableBrowserAlerts}
                      className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-orange-100 hover:text-orange-800 transition-colors"
                    >
                      Enable Desktop Alerts
                    </button>
                  )}
                  {unreadCount > 0 && (
                    <button
                      onClick={handleMarkAllAsRead}
                      className="flex items-center space-x-1 text-[11px] font-semibold text-[#c2410c] hover:text-[#9a3412] dark:text-orange-400 transition-colors"
                    >
                      <Check className="h-3 w-3" />
                      <span>Mark all read</span>
                    </button>
                  )}
                </div>
              </div>

              <nav aria-label="Notification categories" className="my-2 flex flex-wrap gap-1">{[['ALL','All'],['ASSIGNED','Assigned to me'],['APPROVAL','Approvals'],['SYSTEM','System notices']].map(([value,label])=><button key={value} type="button" aria-pressed={notificationFilter===value} onClick={()=>setNotificationFilter(value)} className={'rounded-lg border px-2 py-1 text-xs '+(notificationFilter===value?'bg-stone-100 text-stone-900':'text-stone-600')}>{label}</button>)}</nav>
              {notificationError&&<p role="alert" className="text-sm text-red-700">{notificationError} <button type="button" className="min-h-11 underline" onClick={()=>fetchNotifications(true)}>Retry notifications</button></p>}
              <div className="mt-2 max-h-80 overflow-y-auto space-y-1.5 pr-1">
                {isLoadingNotifications && visibleNotifications.length === 0 ? (
                  <p className="py-6 text-center text-xs text-stone-400">Loading notifications...</p>
                ) : notifications.length === 0 ? (
                  <div className="py-8 text-center">
                    <div className="w-10 h-10 rounded-full bg-[#f4f1ea] dark:bg-stone-800 flex items-center justify-center text-stone-400 mx-auto mb-2">
                      <Bell className="h-5 w-5" />
                    </div>
                    <p className="text-xs font-semibold text-stone-700 dark:text-stone-300">No notifications yet</p>
                    <p className="text-[11px] text-stone-400 mt-0.5">
                      Updates on leads, tasks, payments, and projects will appear here.
                    </p>
                  </div>
                ) : (
                  visibleNotifications.map((n) => (
                    <button
                      type="button"
                      key={n.id}
                      onClick={() => {
                        if (!n.isRead) void handleMarkAsRead(n.id);
                        const href=notificationHref(n);
                        if(href){setIsNotificationsOpen(false);router.push(href)}
                      }}
                      className={`w-full text-left min-h-11 flex items-start space-x-3 rounded-2xl p-2.5 transition-colors cursor-pointer ${
                        n.isRead
                          ? "bg-white dark:bg-[#171412] hover:bg-[#faf9f5] dark:hover:bg-stone-800/40 opacity-75"
                          : "bg-[#fff7ed]/80 dark:bg-orange-950/20 border border-[#fed7aa]/60 dark:border-orange-900/40 hover:bg-[#ffedd5]/60"
                      }`}
                    >
                      <div className="mt-0.5 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-white dark:bg-stone-800 shadow-xs border border-[#ede8df] dark:border-stone-700">
                        {renderNotificationIcon(n.type)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-bold text-stone-900 dark:text-white truncate">{n.title}</p>
                          <span className="text-[10px] text-stone-400 ml-2 whitespace-nowrap">
                            {new Date(n.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                          </span>
                        </div>
                        <p className="text-[11px] text-stone-600 dark:text-stone-300 mt-0.5 leading-snug line-clamp-2">
                          {n.message}
                        </p>
                        <p className="mt-1 text-[10px] text-stone-500">{n.isRead?'Read':'Unread'}{n.ownerName?' · Owner: '+n.ownerName:''}{n.dueAt?' · Due '+new Date(n.dueAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):''}</p>
                        {n.entityType === "ATTENDANCE" && n.entityId && (
                          <span className="inline-block text-[10px] font-bold text-[#c2410c] dark:text-orange-400 mt-1">
                            Open Audit Trail →
                          </span>
                        )}
                      </div>
                      {!n.isRead && (
                        <div className="mt-1.5 h-2 w-2 rounded-full bg-[#ea580c] flex-shrink-0" />
                      )}
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* User Profile Dropdown */}
        <div className="relative" ref={dropdownRef}>
          <button
            onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
            className="flex items-center space-x-2.5 rounded-full p-1.5 pr-2.5 hover:bg-[#f5f2eb] dark:hover:bg-stone-800 border border-transparent hover:border-[#ede8df] dark:hover:border-stone-700 transition-all"
            aria-label="User profile menu"
            ref={profileTrigger}
          >
            <UserAvatar name={user?.name||"User"} avatarUrl={avatarUrl} className="h-8 w-8 text-xs shadow-sm"/>
            <div className="hidden sm:block text-left leading-tight">
              <p className="text-xs font-bold text-stone-900 dark:text-white truncate max-w-[120px]">
                {user?.name || "User"}
              </p>
              <p className="text-[10px] text-stone-500 dark:text-stone-400 font-semibold">
                {user?.role || "CO_FOUNDER"}
              </p>
            </div>
            <ChevronDown className="h-3.5 w-3.5 text-stone-400" />
          </button>

          {isUserMenuOpen && (
            <div className="absolute right-0 mt-2 w-56 rounded-3xl border border-[#ede8df] dark:border-stone-800 bg-white dark:bg-[#171412] p-2.5 shadow-2xl z-50 animate-fade-in">
              <div className="px-3 py-2 border-b border-[#ede8df] dark:border-stone-800">
                <p className="text-xs font-bold text-stone-900 dark:text-white">{user?.name || "User Name"}</p>
                <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">{user?.email || "user@evolix.io"}</p>
                <div className="mt-2">
                  <Badge variant={user?.role === "CO_FOUNDER" ? "default" : "peach"}>
                    {user?.role || "CO_FOUNDER"}
                  </Badge>
                </div>
              </div>

              <div className="pt-1.5">
                {user&&["CO_FOUNDER","EMPLOYEE"].includes(user.role)&&<button className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold hover:bg-stone-100 dark:hover:bg-stone-800" onClick={()=>{setIsUserMenuOpen(false);setProfileOpen(true)}}><User className="h-4 w-4"/>My profile photo</button>}
                <button
                  onClick={handleLogout}
                  className="flex w-full items-center space-x-2 rounded-xl px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Log Out</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      {profileOpen&&user&&<ProfilePhotoDialog user={user} avatarUrl={avatarUrl} onClose={()=>{setProfileOpen(false);requestAnimationFrame(()=>profileTrigger.current?.focus())}} onSaved={url=>{setAvatarUrl(url);router.refresh()}}/>}
    </header>
  );
}
