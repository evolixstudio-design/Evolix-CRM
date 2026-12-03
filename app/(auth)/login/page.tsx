"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Toast } from "@/components/ui/toast";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [isLoading, setIsLoading] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setErrorMsg(data?.error?.message || "Login failed. Please check your credentials.");
        setPassword('');setIsLoading(false);
        return;
      }

      // Redirect safely to callbackUrl (prevent open redirect) or fallback to /dashboard
      let redirectTarget = "/dashboard";
      if (typeof window !== "undefined") {
        const cb = new URLSearchParams(window.location.search).get("callbackUrl");
        if (cb && cb.startsWith("/") && !cb.startsWith("//")) {
          redirectTarget = cb;
        }
      }
      window.location.href = redirectTarget;
    } catch (err) {
      setPassword('');setErrorMsg('Connection failed. Your email is retained. Retry or contact a founder for account recovery.');
      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#faf9f5] dark:bg-[#0c0a09] px-4 relative overflow-hidden select-none">
      {/* Ambient Peach Lighting */}
      <div className="fixed -top-40 -left-40 w-96 h-96 rounded-full bg-orange-200/30 dark:bg-orange-950/15 blur-3xl pointer-events-none -z-10" />
      <div className="fixed -bottom-40 -right-40 w-96 h-96 rounded-full bg-amber-100/30 dark:bg-amber-950/15 blur-3xl pointer-events-none -z-10" />

      {errorMsg && (
        <div className="mb-4 w-full max-w-md">
          <Toast
            type="error"
            title="Authentication Error"
            message={errorMsg}
            onClose={() => setErrorMsg(null)}
          />
        </div>
      )}

      <Card className="w-full max-w-md bg-white dark:bg-[#171412] p-4 sm:p-6 border-[#ede8df] dark:border-stone-800 shadow-bento hover:shadow-bento-hover">
        <CardHeader className="text-center pb-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.jpg"
            alt="EVOLIX OS"
            className="mx-auto mb-3 h-16 w-16 object-contain rounded-2xl shadow-md border border-[#ede8df]/80"
          />
          <CardTitle className="text-2xl font-black tracking-tight text-stone-900 dark:text-white">
            EVOLIX OS
          </CardTitle>
          <CardDescription className="text-xs text-stone-500 dark:text-stone-400 font-semibold mt-1">
            Staff sign-in
          </CardDescription>
        </CardHeader>

        <CardContent><p className="mb-4 text-sm text-stone-600">Clients: open the private quotation, onboarding or delivery link sent by your studio contact. Staff credentials are separate.</p>
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Email Address"
              type="email"
              placeholder="name@your-agency.com" autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              disabled={isLoading}
            />
            <Input
              label="Password"
              type="password"
              placeholder="••••••••" autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              disabled={isLoading}
            />
            <Button
              variant="primary"
              size="lg"
              className="w-full font-bold shadow-md shadow-orange-700/20"
              type="submit"
              disabled={isLoading}
            >
              {isLoading ? "Signing in..." : "Sign In to Evolix OS"}
            </Button>
          </form>

          <div className="mt-6 border-t border-[#ede8df] dark:border-stone-800 pt-4 text-center">
            <Link
              href="/"
              className="text-[#c2410c] dark:text-orange-400 hover:text-[#9a3412] hover:underline text-xs font-semibold"
            >
              ← Return to Public Website
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
