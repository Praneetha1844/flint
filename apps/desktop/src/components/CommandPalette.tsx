"use client";
import { Command } from "cmdk";
import { Gauge, MessageSquare, Moon, Plug, Plus, Shield } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ComponentType } from "react";
import { api } from "@/lib/api";
import { usePoll, usePrefs } from "@/lib/prefs";
import { MODES } from "./Composer";

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { prefs, set } = usePrefs();
  const [sessions] = usePoll(api.sessions, open ? 2000 : 0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const run = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  const Item = ({ icon: Icon, children, onSelect, value }: { icon: ComponentType<{ size?: number }>; children: string; onSelect: () => void; value?: string }) => (
    <Command.Item value={value ?? children} onSelect={run(onSelect)}><Icon size={15} />{children}</Command.Item>
  );

  return (
    <Command.Dialog open={open} onOpenChange={setOpen} label="Command palette" overlayClassName="cmdk-overlay" contentClassName="cmdk-content">
      <Command.Input placeholder="Type a command or search sessions" />
      <Command.List>
        <Command.Empty>Nothing matches.</Command.Empty>
        <Command.Group heading="Go to">
          <Item icon={Plus} onSelect={() => router.push("/")}>New session</Item>
          <Item icon={Plug} onSelect={() => router.push("/settings")}>Providers and settings</Item>
          <Item icon={Gauge} onSelect={() => router.push("/bench")}>Benchmarks</Item>
        </Command.Group>
        <Command.Group heading="Permission mode">
          {MODES.map((m) => <Item key={m.id} icon={Shield} value={`Mode ${m.label}`} onSelect={() => set({ mode: m.id })}>{`Mode: ${m.label}${prefs.mode === m.id ? " (current)" : ""}`}</Item>)}
        </Command.Group>
        <Command.Group heading="Appearance">
          <Item icon={Moon} onSelect={() => set({ theme: prefs.theme === "dark" ? "light" : "dark" })}>{`Switch to ${prefs.theme === "dark" ? "light" : "dark"} theme`}</Item>
        </Command.Group>
        {sessions && sessions.length > 0 && (
          <Command.Group heading="Sessions">
            {sessions.slice(0, 12).map((s) => <Item key={s.id} icon={MessageSquare} value={`Open ${s.title} ${s.id}`} onSelect={() => router.push(`/s/${s.id}`)}>{s.title}</Item>)}
          </Command.Group>
        )}
      </Command.List>
    </Command.Dialog>
  );
}
