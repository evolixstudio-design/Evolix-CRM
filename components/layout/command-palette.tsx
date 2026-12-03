"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  LayoutDashboard,
  Target,
  Users,
  FolderKanban,
  UserCheck,
  CreditCard,
  BarChart3,
  CheckSquare,
  Sun,
  Moon,
  LogOut,
  Radio,
  ArrowRight,
  Loader2,
  Clock,
  Sparkles,
  Globe,
  KeyRound,
} from "lucide-react";
import { UserRole, AuthUser } from "@/types";
import { cn } from "@/lib/utils";
import { useDialogFocus } from '@/components/ui/use-dialog-focus';
import { toggleTheme } from '@/lib/utils/theme';
import type { RecordSearchResult } from '@/lib/services/search.service';

export interface CommandItem {
  id: string;
  name: string;
  category: "Navigation" | "Quick Action" | "Record";
  description?: string;
  href?: string;
  action?: () => void;
  icon: React.ComponentType<{ className?: string }>;
  roles?: UserRole[];
  recordKind?: RecordSearchResult['kind'];
}

export interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  user?: AuthUser | null;
  onToggleTheme?: () => void;
}

export function CommandPalette({
  isOpen,
  onClose,
  user,
  onToggleTheme,
}: CommandPaletteProps) {
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  const [selectedIndex, setSelectedIndex] = React.useState(0);
  const [isSearchingRecords, setIsSearchingRecords] = React.useState(false);
  const [recordResults, setRecordResults] = React.useState<CommandItem[]>([]);
  const [searchError, setSearchError] = React.useState<string | null>(null);
  const [searchAttempt, setSearchAttempt] = React.useState(0);
  const [recordFilter, setRecordFilter] = React.useState<'' | RecordSearchResult['kind']>('');
  const inputRef = React.useRef<HTMLInputElement>(null);
  const dialog = useDialogFocus(isOpen, onClose);

  // Focus input on open
  React.useEffect(() => {
    if (isOpen) {
      setQuery("");
      setSelectedIndex(0);
      setRecordResults([]);
      setRecordFilter('');
      setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
    }
  }, [isOpen]);

  // Base navigation items with strict role gating
  const navigationItems: CommandItem[] = React.useMemo(() => {
    const items: CommandItem[] = [
      {
        id: "nav-dashboard",
        name: "Dashboard",
        category: "Navigation",
        description: "Overview metrics & quick stats",
        href: "/dashboard",
        icon: LayoutDashboard,
      },
      {
        id: "nav-attendance",
        name: "Attendance",
        category: "Navigation",
        description: "Check in / Check out & shift logs",
        href: "/attendance",
        icon: UserCheck,
      },
      {
        id: "nav-workboard",
        name: "Workboard",
        category: "Navigation",
        description: "Agency tasks & team Kanban board",
        href: "/workboard",
        icon: CheckSquare,
        roles: ["CO_FOUNDER"],
      },
      {
        id: "nav-leads",
        name: "Leads & Pipeline",
        category: "Navigation",
        description: "Sales CRM, inbound deals & calls",
        href: "/leads",
        icon: Target,
        roles: ["CO_FOUNDER"],
      },
      {
        id: "nav-quotations",
        name: "Quotations & Proposals",
        category: "Navigation",
        description: "Generate A4 PDF quotations",
        href: "/quotations",
        icon: CreditCard,
        roles: ["CO_FOUNDER"],
      },
      {
        id: "nav-invoices",
        name: "Invoices & Billing",
        category: "Navigation",
        description: "Client billing & tax invoices",
        href: "/invoices",
        icon: CreditCard,
        roles: ["CO_FOUNDER"],
      },
      {
        id: "nav-recurring",
        name: "Recurring Deals",
        category: "Navigation",
        description: "Monthly retainers & renewal tracking",
        href: "/recurring",
        icon: CreditCard,
        roles: ["CO_FOUNDER"],
      },
      {
        id: "nav-clients",
        name: "Clients & Onboarding",
        category: "Navigation",
        description: "Directory, accounts & deliverables",
        href: "/clients",
        icon: Users,
      },
      {
        id: "nav-projects",
        name: "Projects & Deliverables",
        category: "Navigation",
        description: "Phases, milestones & assigned members",
        href: "/projects",
        icon: FolderKanban,
      },
      {
        id: "nav-sites",
        name: "Sites & Access Manager",
        category: "Navigation",
        description: "Internal products, client sites, components & domains",
        href: "/sites",
        icon: Globe,
      },
      {
        id: "nav-credentials",
        name: "Credentials Registry",
        category: "Navigation",
        description: "Accounts, encrypted secrets and explicit access",
        href: "/credentials",
        icon: KeyRound,
        roles: ["CO_FOUNDER", "EMPLOYEE"],
      },
      { id: 'nav-email', name: 'Email Studio', category: 'Navigation', description: 'Individual email, inbox and approved outreach', href: '/email', icon: Users, roles: ['CO_FOUNDER', 'EMPLOYEE'] },
      { id: 'nav-payroll', name: 'Payroll and payslips', category: 'Navigation', description: 'Reviewed payroll and your permitted payslips', href: '/payroll', icon: CreditCard },
      {
        id: "nav-tasks",
        name: "My Tasks",
        category: "Navigation",
        description: "Assigned tasks, deadlines & checklist",
        href: "/tasks",
        icon: CheckSquare,
      },
      {
        id: "nav-team",
        name: "Team & Staff",
        category: "Navigation",
        description: "User management & intern onboarding",
        href: "/team",
        icon: UserCheck,
        roles: ["CO_FOUNDER"],
      },
      {
        id: "nav-finance",
        name: "Finance & Profitability",
        category: "Navigation",
        description: "Revenue, expenses & cashflow",
        href: "/finance",
        icon: CreditCard,
        roles: ["CO_FOUNDER"],
      },
      {
        id: "nav-activity",
        name: "Audit Trail",
        category: "Navigation",
        description: "Immutable system activity logs",
        href: "/activity",
        icon: BarChart3,
        roles: ["CO_FOUNDER"],
      },
      {
        id: "nav-reports",
        name: "Reports & Analytics",
        category: "Navigation",
        description: "Operational insights & reports",
        href: "/reports",
        icon: BarChart3,
      },
    ];

    const userRole = user?.role || "INTERN";
    return items.filter((item) => !item.roles || item.roles.includes(userRole));
  }, [user?.role]);

  // Quick Action items
  const quickActions: CommandItem[] = React.useMemo(() => {
    return ([
      {
        id: "qa-kiosk",
        roles: ["CO_FOUNDER"],
        name: "Open Attendance Kiosk",
        category: "Quick Action",
        description: "Full-screen office QR display",
        href: "/attendance/kiosk",
        icon: Radio,
      },
      {
        id: "qa-theme",
        name: "Toggle Light / Dark Theme",
        category: "Quick Action",
        description: "Switch application visual appearance",
        action: () => {
          if (onToggleTheme) onToggleTheme(); else toggleTheme();
          onClose();
        },
        icon: Sun,
      },
      {
        id: "qa-logout",
        name: "Log Out",
        category: "Quick Action",
        description: "Safely end current session",
        action: async () => {
          try {
            await fetch("/api/auth/logout", { method: "POST" });
            window.location.href = "/login";
          } catch {
            window.location.href = "/login";
          }
        },
        icon: LogOut,
      },
    ] as CommandItem[]).filter(item => !item.roles || item.roles.includes(user?.role || "INTERN"));
  }, [onToggleTheme, onClose, user?.role]);

  // A single bounded search returns authorized summaries and the current record links.
  React.useEffect(() => {
    if (!isOpen || query.trim().length < 2) { setRecordResults([]); setSearchError(null); setIsSearchingRecords(false); return; }
    const controller = new AbortController();
    setRecordResults([]); setSearchError(null); setIsSearchingRecords(true);
    const timer = setTimeout(async () => {
      try {
        const response = await fetch('/api/search?q=' + encodeURIComponent(query.trim()), { signal: controller.signal, cache: 'no-store' });
        const json = await response.json();
        if (!response.ok || !json.success) throw new Error(json.error?.message || 'Could not search records.');
        const icons = { TASK: CheckSquare, PROJECT: FolderKanban, CLIENT: Users, LEAD: Target };
        if (!controller.signal.aborted) setRecordResults((json.data as RecordSearchResult[]).map(record => ({ id: record.kind + '-' + record.id, name: record.name, category: 'Record', recordKind: record.kind, description: record.description, href: record.href, icon: icons[record.kind] })));
      } catch (error) {
        if (!controller.signal.aborted) setSearchError(error instanceof Error ? error.message : 'Could not search records.');
      } finally { if (!controller.signal.aborted) setIsSearchingRecords(false); }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [isOpen, query, user?.role, searchAttempt]);

  // Filter static items by query
  const filteredStaticItems = React.useMemo(() => {
    const q = query.toLowerCase().trim();
    if (!q) return [...navigationItems, ...quickActions];

    return [...navigationItems, ...quickActions].filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        (item.description && item.description.toLowerCase().includes(q))
    );
  }, [query, navigationItems, quickActions]);

  const allVisibleItems = React.useMemo(() => {
    return [...filteredStaticItems, ...recordResults.filter(item => !recordFilter || item.recordKind === recordFilter)];
  }, [filteredStaticItems, recordResults, recordFilter]);

  // Execute selected item
  const handleSelect = React.useCallback(
    (item: CommandItem) => {
      onClose();
      if (item.action) {
        item.action();
      } else if (item.href) {
        router.push(item.href);
      }
    },
    [onClose, router]
  );

  // Keyboard navigation
  React.useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && (e.target as HTMLElement).closest('button:not([data-command-result])')) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((prev) =>
          prev < allVisibleItems.length - 1 ? prev + 1 : 0
        );
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((prev) =>
          prev > 0 ? prev - 1 : allVisibleItems.length - 1
        );
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (allVisibleItems[selectedIndex]) {
          handleSelect(allVisibleItems[selectedIndex]);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose, allVisibleItems, selectedIndex, handleSelect]);

  if (!isOpen) return null;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[80] flex items-start justify-center bg-stone-950/50 backdrop-blur-sm p-4 pt-16 sm:pt-24 overflow-y-auto animate-fade-in"
      ref={dialog}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Command Search"
    >
      <div className="relative w-full max-w-xl rounded-3xl bg-white dark:bg-[#171412] shadow-2xl border border-[#ede8df] dark:border-stone-800 overflow-hidden flex flex-col transition-all">
        {/* Search Input Bar */}
        <div className="flex items-center px-4 py-3.5 border-b border-[#ede8df] dark:border-stone-800 bg-[#faf9f5]/50 dark:bg-[#0c0a09]/50">
          <Search className="w-5 h-5 text-stone-400 dark:text-stone-500 shrink-0 ml-1" />
          <input
            ref={inputRef}
            aria-label="Search CRM"
            maxLength={100}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Type a command, page name, or search records..."
            className="flex-1 bg-transparent px-3 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none"
          />
          {isSearchingRecords && (
            <Loader2 className="w-4 h-4 text-orange-600 animate-spin mr-2" />
          )}
          <kbd className="hidden sm:inline-flex items-center text-[10px] font-mono bg-[#f5f2eb] dark:bg-stone-800 text-stone-500 dark:text-stone-400 px-2 py-0.5 rounded-lg border border-[#ede8df] dark:border-stone-700">
            ESC
          </kbd>
        </div>

        {searchError && <div role="alert" className="px-4 py-3 text-sm text-red-700">{searchError} <button type="button" onClick={() => setSearchAttempt(value => value + 1)} className="min-h-11 underline">Retry record search</button></div>}
        {query.trim().length >= 2 && <div role="group" aria-label="Record type" className="flex flex-wrap gap-1 border-b border-stone-200 px-3 py-2 dark:border-stone-800">
          {([['', 'All records'], ['TASK', 'Tasks'], ['PROJECT', 'Projects'], ...(user?.role === 'CO_FOUNDER' ? [['CLIENT', 'Businesses'], ['LEAD', 'Leads']] : [])] as [typeof recordFilter, string][]).map(([kind, label]) => <button key={kind} type="button" data-search-type-filter={kind || 'ALL'} aria-pressed={recordFilter === kind} onClick={() => { setRecordFilter(kind); setSelectedIndex(0); }} className={cn('min-h-11 rounded-lg px-3 text-xs font-medium', recordFilter === kind ? 'bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200' : 'text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800')}>{label}</button>)}
        </div>}
        {/* Results List */}
        <div className="max-h-96 overflow-y-auto p-2 space-y-1">
          {allVisibleItems.length === 0 ? (
            <div className="p-8 text-center text-stone-500 dark:text-stone-400 text-xs">
              No matching commands or authorized records found for &ldquo;{query}&rdquo;
            </div>
          ) : (
            allVisibleItems.map((item, index) => {
              const Icon = item.icon;
              const isSelected = index === selectedIndex;

              return (
                <button
                  type="button"
                  data-command-result
                  key={item.id}
                  onClick={() => handleSelect(item)}
                  onMouseEnter={() => setSelectedIndex(index)}
                  onFocus={() => setSelectedIndex(index)}
                  className={cn(
                    "w-full text-left min-h-11 flex items-center justify-between px-3.5 py-2.5 rounded-2xl cursor-pointer transition-colors duration-150 text-xs",
                    isSelected
                      ? "bg-[#ffedd5]/60 text-stone-900 dark:bg-stone-800 dark:text-white"
                      : "text-stone-700 dark:text-stone-300 hover:bg-[#faf9f5] dark:hover:bg-stone-800/40"
                  )}
                >
                  <div className="flex items-center space-x-3 overflow-hidden">
                    <div
                      className={cn(
                        "w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors",
                        isSelected
                          ? "bg-gradient-to-tr from-[#c2410c] to-[#ea580c] text-white shadow-sm shadow-orange-600/30"
                          : "bg-[#f5f2eb] dark:bg-stone-800 text-stone-600 dark:text-stone-400"
                      )}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="truncate">
                      <div className="font-semibold text-stone-900 dark:text-stone-100 flex items-center space-x-2">
                        <span>{item.name}</span>
                        {item.category === "Record" && (
                          <span className="text-[10px] bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300 px-1.5 py-0.2 rounded-full font-medium">
                            CRM record
                          </span>
                        )}
                      </div>
                      {item.description && (
                        <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                          {item.description}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center space-x-2 shrink-0 ml-2">
                    <span className="text-[10px] text-stone-400 uppercase font-mono">
                      {item.recordKind ? { TASK: 'Task', PROJECT: 'Project', CLIENT: 'Business', LEAD: 'Lead' }[item.recordKind] : item.category}
                    </span>
                    {isSelected && (
                      <ArrowRight className="w-3.5 h-3.5 text-[#c2410c] dark:text-orange-400" />
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer shortcuts helper */}
        <div className="px-4 py-2 bg-[#f5f2eb]/60 dark:bg-[#0c0a09]/60 border-t border-[#ede8df] dark:border-stone-800 flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400">
          <div className="flex items-center space-x-3">
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-stone-800 border border-[#ede8df] dark:border-stone-700 font-mono text-[10px] mr-1">
                ↑↓
              </kbd>
              Navigate
            </span>
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-stone-800 border border-[#ede8df] dark:border-stone-700 font-mono text-[10px] mr-1">
                ↵
              </kbd>
              Select
            </span>
          </div>
          <span className="text-[10px] text-stone-400">Evolix OS Command Engine</span>
        </div>
      </div>
    </div>
  );
}

