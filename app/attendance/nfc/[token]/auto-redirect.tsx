"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

interface AutoRedirectProps {
  target?: string;
  delaySeconds?: number;
}

export function AutoRedirect({ target = "/attendance", delaySeconds = 3 }: AutoRedirectProps) {
  const router = useRouter();
  const [secondsLeft, setSecondsLeft] = React.useState(delaySeconds);

  React.useEffect(() => {
    if (secondsLeft <= 0) {
      router.push(target);
      return;
    }

    const timer = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          clearInterval(timer);
          router.push(target);
          return 0;
        }
        return s - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [secondsLeft, target, router]);

  return (
    <div className="space-y-2 pt-2">
      <Button
        onClick={() => router.push(target)}
        className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-2.5 rounded-xl shadow-sm text-xs flex items-center justify-center gap-2"
      >
        <span>Open Attendance Dashboard {secondsLeft > 0 ? `(${secondsLeft}s)` : ""}</span>
        <ArrowRight className="h-3.5 w-3.5" />
      </Button>
      <p className="text-[11px] text-center text-slate-400 font-medium">
        {secondsLeft > 0 ? `Redirecting to live dashboard in ${secondsLeft}s...` : "Redirecting..."}
      </p>
    </div>
  );
}
