"use client";
import { use } from "react";
import { SessionView } from "@/components/SessionView";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <SessionView id={use(params).id} />;
}
