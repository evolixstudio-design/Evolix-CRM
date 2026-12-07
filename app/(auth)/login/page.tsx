"use client";

import * as React from "react";
import Image from "next/image";
import {prepareLoginReveal} from "@/components/layout/login-reveal";
import {safeLoginRedirect} from "@/lib/auth/safe-login-redirect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Toast } from "@/components/ui/toast";

export default function LoginPage() {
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

      const callback=new URLSearchParams(window.location.search).get("callbackUrl");
      prepareLoginReveal();
      window.location.href=safeLoginRedirect(callback,window.location.origin);
    } catch (err) {
      setPassword('');setErrorMsg('Connection failed. Your email is retained. Retry or contact a founder for account recovery.');
      setIsLoading(false);
    }
  };

  return (
    <main className="grid min-h-screen bg-[#faf9f5] text-stone-900 dark:bg-[#0c0a09] dark:text-stone-100 lg:grid-cols-2">
      <section aria-labelledby="login-heading" className="order-1 flex items-center justify-center px-6 py-12 sm:px-12 lg:order-2 lg:px-16">
        <div className="w-full max-w-[400px]">
          <div className="mb-10 flex items-center gap-3 lg:hidden"><Image src="/logo.jpg" alt="Evolix Studio" unoptimized priority width={44} height={44} className="rounded-xl"/><span className="text-sm font-semibold tracking-wide">EVOLIX OS</span></div>
          <h1 id="login-heading" className="text-3xl font-semibold tracking-tight sm:text-4xl">Sign in</h1>
<div className="h-8" />
          {errorMsg&&<Toast type="error" title="Authentication Error" message={errorMsg} onClose={()=>setErrorMsg(null)} className="mb-5 max-w-none"/>}
          <form onSubmit={handleSubmit} className="space-y-5">
            <Input label="Email Address" type="email" placeholder="name@your-agency.com" autoComplete="username" value={email} onChange={event=>setEmail(event.target.value)} required disabled={isLoading}/>
            <Input label="Password" type="password" placeholder="Enter your password" autoComplete="current-password" value={password} onChange={event=>setPassword(event.target.value)} required disabled={isLoading}/>
            <Button variant="primary" size="lg" className="w-full font-semibold" type="submit" disabled={isLoading}>{isLoading?"Signing in...":"Sign in"}</Button>
          </form>
          <p className="mt-6 text-xs leading-5 text-stone-500 dark:text-stone-400">Need access or help signing in? Contact a founder.</p>

        </div>
      </section>
      <section aria-label="Evolix Studio" className="relative order-2 flex min-h-[28rem] flex-col justify-between overflow-hidden bg-[#1c1917] px-8 py-10 text-[#faf7ef] sm:px-12 lg:order-1 lg:min-h-screen lg:px-16 lg:py-14">
        <div className="relative z-10 flex items-center gap-3"><Image src="/logo.jpg" alt="Evolix Studio logo" unoptimized priority width={52} height={52} className="rounded-xl"/><div><p className="text-base font-semibold tracking-[0.12em]">EVOLIX STUDIO</p></div></div>
        <div className="relative z-10 max-w-lg py-16 lg:py-20"><span className="mb-8 block h-1 w-12 bg-[#c58b36]" aria-hidden="true"/><h2 className="font-serif text-4xl leading-[1.12] tracking-tight sm:text-5xl xl:text-6xl">Built with purpose.<br/><span className="text-[#e8ba77]">Delivered with care.</span></h2></div>
        <div className="relative z-10 flex flex-wrap items-end justify-between gap-5 border-t border-stone-700 pt-6"><a href="https://evolix-studio.in" target="_blank" rel="noopener noreferrer" className="min-h-11 content-center text-sm text-[#e8ba77] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e8ba77]">evolix-studio.in ↗</a></div>
      </section>
    </main>
  );
}
