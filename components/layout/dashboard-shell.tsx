"use client";

import * as React from "react";
import { Sidebar } from "./sidebar";
import { Header } from "./header";
import nextDynamic from 'next/dynamic';
const CommandPalette=nextDynamic(()=>import('./command-palette').then(m=>m.CommandPalette));
import { Drawer } from "@/components/ui/drawer";
import { AuthUser } from "@/types";
import {WorkspaceUserContext} from './workspace-user';

const AppearancePreview=nextDynamic(()=>import('./appearance-preview').then(m=>m.AppearancePreview));

export interface DashboardShellProps {
  user: AuthUser | null;
  appearancePreview?: boolean;
  children: React.ReactNode;
}

export function DashboardShell({ user, children, appearancePreview = false }: DashboardShellProps) {
  const [isCollapsed, setIsCollapsed] = React.useState(false);
  const [isMobileOpen, setIsMobileOpen] = React.useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = React.useState(false);

  // The approved surface is the default; the local/staging review control may override it.
  React.useEffect(() => {
    if (appearancePreview) return;
    document.documentElement.dataset.workspaceAppearance = 'glass';
    return () => { delete document.documentElement.dataset.workspaceAppearance; };
  }, [appearancePreview]);

  // Global keyboard shortcut for Command Palette (⌘K / Ctrl+K)
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (<WorkspaceUserContext.Provider value={user}>
    <div data-surface="shell" className="min-h-screen bg-[#faf9f5] dark:bg-[#0c0a09] text-stone-900 dark:text-stone-100 relative overflow-x-hidden selection:bg-[#ffedd5] selection:text-[#c2410c]">
      {/* Ambient Peach Glows */}
      <div className="fixed -top-40 -left-40 w-96 h-96 rounded-full bg-orange-200/25 dark:bg-orange-950/15 blur-3xl pointer-events-none -z-10" />
      <div className="fixed top-1/3 -right-40 w-96 h-96 rounded-full bg-amber-100/25 dark:bg-amber-950/15 blur-3xl pointer-events-none -z-10" />

      {/* Desktop & Tablet Sidebar */}
      <div className="fixed left-0 top-0 z-40 hidden lg:block h-screen overflow-hidden">
        <Sidebar
          userRole={user?.role}
          isCollapsed={isCollapsed}
          onToggleCollapse={() => setIsCollapsed(!isCollapsed)}
        />
      </div>

      {/* Mobile Navigation Drawer */}
      <Drawer
        isOpen={isMobileOpen}
        onClose={() => setIsMobileOpen(false)}
        side="left"
        className="p-0 border-r border-[#ede8df] dark:border-stone-800 bg-[#faf9f5] dark:bg-[#0c0a09] w-72 max-w-[288px] overflow-hidden"
      >
        <Sidebar
          userRole={user?.role}
          onNavigate={() => setIsMobileOpen(false)}
        />
      </Drawer>

      {/* Command Palette Dialog */}
      {isCommandPaletteOpen&&<CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        user={user}
      />}

      {/* Main Content Area */}
      <div
        className={`flex flex-col min-h-screen transition-all duration-300 ${
          isCollapsed ? "lg:pl-20" : "lg:pl-64"
        }`}
      >
        <Header
          title="Evolix OS"
          user={user}
          onOpenMobileMenu={() => setIsMobileOpen(true)}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
        />
        {appearancePreview && <AppearancePreview />}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div></WorkspaceUserContext.Provider>
  );
}
