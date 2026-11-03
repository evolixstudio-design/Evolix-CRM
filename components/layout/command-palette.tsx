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

export interface CommandItem {
  id: string;
  name: string;
  category: "Navigation" | "Quick Action" | "Record";
  description?: string;
  href?: string;
  action?: () => void;
  icon: React.ComponentType<{ className?: string }>;
  roles?: UserRole[];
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
  const inputRef = React.useRef<HTMLInputElement>(null);

  // Focus input on open
  React.useEffect(() => {
    if (isOpen) {
      setQuery("");
      setSelectedIndex(0);
      setRecordResults([]);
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
        name: "Smart Attendance",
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
        description: "Secure account metadata & external vault pointers",
        href: "/credentials",
        icon: KeyRound,
        roles: ["CO_FOUNDER", "EMPLOYEE"],
      },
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
    return [
      {
        id: "qa-kiosk",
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
          if (onToggleTheme) onToggleTheme();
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
    ];
  }, [onToggleTheme, onClose]);

  // Debounced search for authorized live CRM entities (Tasks, Projects, Clients, Leads)
  React.useEffect(() => {
    if (!query.trim() || query.length < 2) {
      setRecordResults([]);
      setIsSearchingRecords(false);
      return;
    }

    let isCancelled = false;
    setIsSearchingRecords(true);

    const timer = setTimeout(async () => {
      try {
        const results: CommandItem[] = [];
        const isCoFounder = user?.role === "CO_FOUNDER";

        // Query Tasks (authorized for all roles)
        try {
          const taskRes = await fetch(`/api/tasks?search=${encodeURIComponent(query)}&limit=3`);
          if (taskRes.ok) {
            const json = await taskRes.json();
            if (json.success && Array.isArray(json.data?.tasks)) {
              json.data.tasks.forEach((t: { id: string; title: string; priority?: string }) => {
                results.push({
                  id: `task-${t.id}`,
                  name: `Task: ${t.title}`,
                  category: "Record",
                  description: `Priority: ${t.priority || "NORMAL"}`,
                  href: `/tasks?selected=${t.id}`,
                  icon: CheckSquare,
                });
              });
            }
          }
        } catch {
          // Ignore network errors in query
        }

        // Query Projects
        try {
          const projRes = await fetch(`/api/projects?search=${encodeURIComponent(query)}&limit=3`);
          if (projRes.ok) {
            const json = await projRes.json();
            if (json.success && Array.isArray(json.data?.projects)) {
              json.data.projects.forEach((p: { id: string; name: string; status?: string }) => {
                results.push({
                  id: `proj-${p.id}`,
                  name: `Project: ${p.name}`,
                  category: "Record",
                  description: `Status: ${p.status || "ACTIVE"}`,
                  href: `/projects?selected=${p.id}`,
                  icon: FolderKanban,
                });
              });
            }
          }
        } catch {
          // Ignore
        }

        // Query Leads & Clients (CO_FOUNDER only)
        if (isCoFounder) {
          try {
            const leadRes = await fetch(`/api/leads?search=${encodeURIComponent(query)}&limit=3`);
            if (leadRes.ok) {
              const json = await leadRes.json();
              if (json.success && Array.isArray(json.data?.leads)) {
                json.data.leads.forEach((l: { id: string; contactName: string; companyName?: string }) => {
                  results.push({
                    id: `lead-${l.id}`,
                    name: `Lead: ${l.contactName}${l.companyName ? ` (${l.companyName})` : ""}`,
                    category: "Record",
                    description: "Sales Lead in pipeline",
                    href: `/leads?selected=${l.id}`,
                    icon: Target,
                  });
                });
              }
            }
          } catch {
            // Ignore
          }
        }

        if (!isCancelled) {
          setRecordResults(results);
          setIsSearchingRecords(false);
        }
      } catch {
        if (!isCancelled) {
          setIsSearchingRecords(false);
        }
      }
    }, 250);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [query, user?.role]);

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
    return [...filteredStaticItems, ...recordResults];
  }, [filteredStaticItems, recordResults]);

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
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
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
      className="fixed inset-0 z-50 flex items-start justify-center bg-stone-950/50 backdrop-blur-sm p-4 pt-16 sm:pt-24 overflow-y-auto animate-fade-in"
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
                <div
                  key={item.id}
                  onClick={() => handleSelect(item)}
                  onMouseEnter={() => setSelectedIndex(index)}
                  className={cn(
                    "flex items-center justify-between px-3.5 py-2.5 rounded-2xl cursor-pointer transition-colors duration-150 text-xs",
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
                            Live CRM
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
                      {item.category}
                    </span>
                    {isSelected && (
                      <ArrowRight className="w-3.5 h-3.5 text-[#c2410c] dark:text-orange-400" />
                    )}
                  </div>
                </div>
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

