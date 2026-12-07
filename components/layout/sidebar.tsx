"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname,useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Target,
  Users,
  Handshake,
  FolderKanban,
  UserCheck,
  CreditCard,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  CheckSquare,
  Globe,
  KeyRound,
  Mail,
  MessageSquare,
  Receipt,
  Settings,
  Archive,
} from "lucide-react";
import { cn } from "@/lib/utils";

import { UserRole } from "@/types";

export interface NavItem {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: UserRole[];
}

const navItems: NavItem[] = [
  { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { name: "Attendance", href: "/attendance", icon: UserCheck },
  { name: "Payroll", href: "/payroll", icon: Receipt },
  { name: "Workboard", href: "/workboard", icon: CheckSquare, roles: ["CO_FOUNDER"] },
  { name: "Leads", href: "/leads", icon: Target, roles: ["CO_FOUNDER"] },
  { name: "Quotations", href: "/quotations", icon: CreditCard, roles: ["CO_FOUNDER"] },
  { name: "Invoices", href: "/invoices", icon: CreditCard, roles: ["CO_FOUNDER"] },
  { name: "Recurring Deals", href: "/recurring", icon: CreditCard, roles: ["CO_FOUNDER"] },
  { name: "WhatsApp Studio", href: "/whatsapp", icon: MessageSquare, roles: ["CO_FOUNDER"] },
  { name: "Email Studio", href: "/email", icon: Mail, roles: ["CO_FOUNDER","EMPLOYEE"] },
  { name: "Clients & Onboarding", href: "/clients", icon: Users },
  { name: "Projects", href: "/projects", icon: FolderKanban },
  { name: "Sites & Access", href: "/sites", icon: Globe },
  { name: "Credentials", href: "/credentials", icon: KeyRound, roles: ["CO_FOUNDER", "EMPLOYEE"] },
  { name: "Tasks", href: "/tasks", icon: CheckSquare },
  { name: "Team & Staff", href: "/team", icon: UserCheck, roles: ["CO_FOUNDER"] },
  { name: "Finance", href: "/finance", icon: CreditCard, roles: ["CO_FOUNDER"] },
  { name: "Audit Trail", href: "/activity", icon: BarChart3, roles: ["CO_FOUNDER"] },
  { name: "Reports & Activity", href: "/reports", icon: BarChart3 },
  { name: "Archive Vault", href: "/archive", icon: Archive, roles: ["CO_FOUNDER"] },
  { name: "Settings", href: "/settings", icon: Settings, roles: ["CO_FOUNDER"] },
];

export interface SidebarProps {
  userRole?: UserRole;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
}
const navigationGroups=[{name:'Workspace',routes:['/dashboard']},{name:'Sales',routes:['/leads','/quotations','/email','/whatsapp']},{name:'Delivery',routes:['/workboard','/projects','/tasks']},{name:'Clients',routes:['/clients','/recurring']},{name:'Operations',routes:['/sites','/credentials']},{name:'People',routes:['/attendance','/team']},{name:'Finance',routes:['/invoices','/payroll','/finance']},{name:'Agency',routes:['/reports','/activity','/archive','/settings']}];

export function Sidebar({
  userRole = "CO_FOUNDER",
  isCollapsed = false,
  onToggleCollapse,
  onNavigate,
}: SidebarProps) {
  const pathname = usePathname();
  const router=useRouter();

  const filteredNav = navigationGroups.flatMap(group=>group.routes.map(route=>navItems.find(item=>item.href===route)).filter((item):item is NavItem=>Boolean(item)&&(!item!.roles||item!.roles.includes(userRole))).map(item=>({...item,group:group.name})));

  return (
    <aside data-surface="sidebar"
      className={cn(
        "h-full flex flex-col border-r border-[#ede8df] dark:border-stone-800 bg-[#faf9f5] dark:bg-[#0c0a09] text-stone-700 dark:text-stone-300 transition-all duration-300 select-none",
        isCollapsed ? "w-20" : "w-64"
      )}
    >
      {/* Brand Header */}
      <div
        className={cn(
          "flex h-16 shrink-0 items-center border-b border-[#ede8df] dark:border-stone-800 px-4",
          isCollapsed ? "justify-center" : "justify-between"
        )}
      >
        <div className="flex items-center space-x-3 overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            data-brand-target
            src="/logo.jpg"
            alt="EVOLIX OS"
            className="h-9 w-9 flex-shrink-0 object-contain rounded-xl shadow-sm border border-[#ede8df]/60"
          />
          {!isCollapsed && (
            <div className="truncate">
              <h1 className="text-sm font-extrabold tracking-wider text-stone-900 dark:text-white">
                EVOLIX OS
              </h1>
              <p className="text-[10px] text-stone-500 dark:text-stone-400 font-semibold tracking-tight truncate">
                Agency Operating System
              </p>
            </div>
          )}
        </div>

        {onToggleCollapse && !isCollapsed && (
          <button
            onClick={onToggleCollapse}
            className="hidden lg:flex w-8 h-8 rounded-full items-center justify-center text-stone-400 hover:bg-[#f5f2eb] dark:hover:bg-stone-800 hover:text-stone-700 dark:hover:text-stone-200 transition-colors"
            title="Collapse Sidebar"
            aria-label="Collapse Sidebar"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Navigation List - Smoothly Scrollable with Custom Scrollbar */}
      <nav className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden space-y-1.5 px-3 py-4">
        {filteredNav.map((item,index) => {
          const Icon = item.icon;
          const isActive =
            pathname === item.href || pathname.startsWith(item.href + "/");

          return (
            <React.Fragment key={item.name}>
            {!isCollapsed&&(index===0||filteredNav[index-1].group!==item.group)&&<h2 className="px-2 pt-3 pb-1 text-[11px] font-medium text-stone-500">{item.group}</h2>}
            <Link
              href={item.href}
              prefetch={false}
              onPointerEnter={()=>router.prefetch(item.href)}
              onFocus={()=>router.prefetch(item.href)}
              onClick={onNavigate}
              title={isCollapsed ? item.name : undefined}
              className={cn(
                "group flex min-h-11 items-center space-x-3 rounded-lg px-2.5 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600/40",
                isActive
                  ? "bg-[#ffedd5]/50 dark:bg-stone-800/80 text-stone-900 dark:text-white font-bold"
                  : "text-stone-600 dark:text-stone-400 hover:bg-stone-200/40 dark:hover:bg-stone-800/40 hover:text-stone-900 dark:hover:text-stone-100",
                isCollapsed && "justify-center px-0 space-x-0"
              )}
            >
              {/* Floating Circular Icon Container */}
              <div
                className={cn(
                  "w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors",
                  isActive
                    ? "bg-[#c2410c] text-white"
                    : "bg-[#f4f1ea] dark:bg-stone-800/80 text-stone-600 dark:text-stone-300 group-hover:bg-[#ffedd5] group-hover:text-[#9a3412] dark:group-hover:bg-stone-700 dark:group-hover:text-orange-300 shadow-sm"
                )}
              >
                <Icon className="h-4 w-4" />
              </div>
              {!isCollapsed && <span className="truncate">{item.name}</span>}
            </Link>
            </React.Fragment>
          );
        })}
      </nav>

      {/* Collapse Expand Button for Tablet/Desktop */}
      {onToggleCollapse && isCollapsed && (
        <div className="p-3 shrink-0 border-t border-[#ede8df] dark:border-stone-800 flex justify-center hidden lg:flex">
          <button
            onClick={onToggleCollapse}
            className="w-10 h-10 rounded-full bg-[#f4f1ea] hover:bg-[#ffedd5] text-stone-600 hover:text-[#9a3412] dark:bg-stone-800 dark:text-stone-300 dark:hover:bg-stone-700 dark:hover:text-orange-400 flex items-center justify-center shadow-sm transition-colors"
            title="Expand Sidebar"
            aria-label="Expand Sidebar"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </aside>
  );
}
