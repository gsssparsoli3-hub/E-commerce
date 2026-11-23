"use client";

import { Loader2 } from "lucide-react";
import Image from "next/image";

export function SplashScreen() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background">
      <Image src="/brand/logo.png" alt="" width={64} height={64} className="h-16 w-16 rounded-2xl object-contain" priority />
      <div className="flex items-center gap-2 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span className="text-sm font-medium">Loading your store…</span>
      </div>
    </div>
  );
}
