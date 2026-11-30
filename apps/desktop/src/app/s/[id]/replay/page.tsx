"use client";
import { use } from "react";
import { ReplayView } from "@/components/ReplayView";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <ReplayView id={use(params).id} />;
}
