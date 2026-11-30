"use client";
import type { ReactNode } from "react";
import { Toaster } from "sonner";
import { PrefsProvider, usePrefs } from "@/lib/prefs";
import { CommandPalette } from "./CommandPalette";
import { Sidebar } from "./Sidebar";

function Inner({ children }: { children: ReactNode }) {
  const { prefs } = usePrefs();
  return (
    <div className="app">
      <Sidebar />
      {children}
      <CommandPalette />
      <Toaster theme={prefs.theme} position="bottom-center" toastOptions={{ style: { background: "var(--bg-2)", border: "1px solid var(--line)", color: "var(--t1)", fontFamily: "var(--sans)" } }} />
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <PrefsProvider>
      <Inner>{children}</Inner>
    </PrefsProvider>
  );
}
