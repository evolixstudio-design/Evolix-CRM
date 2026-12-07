import type { Metadata } from "next";
import "./globals.css";
import "./glass-preview.css";
import {LoginReveal} from "@/components/layout/login-reveal";
import "./workspace-motion.css";

export const metadata: Metadata = {
  title: "Evolix OS — Agency workspace",
  description: "The Evolix Studio team workspace",
  icons: {
    icon: "/evolix-logo.png",
    shortcut: "/evolix-logo.png",
    apple: "/evolix-logo.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  if (sessionStorage.getItem('evolix-login-reveal') === '1' && location.pathname !== '/login' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
                    document.documentElement.dataset.loginReveal = 'pending';
                    setTimeout(function() { if (document.documentElement.dataset.loginReveal !== 'pending') return; delete document.documentElement.dataset.loginReveal; sessionStorage.removeItem('evolix-login-reveal'); window.dispatchEvent(new Event('evolix:login-reveal-finished')); }, 1800);
                  }
                  var saved = localStorage.getItem('theme');
                  if (saved === 'dark') {
                    document.documentElement.classList.add('dark');
                  } else {
                    document.documentElement.classList.remove('dark');
                    if (!saved) {
                      localStorage.setItem('theme', 'light');
                    }
                  }
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body className="min-h-screen bg-[#faf9f5] dark:bg-[#0c0a09] text-stone-900 dark:text-stone-100 antialiased font-sans">
        {process.env.APP_ENV === "staging" && <div role="status" className="bg-amber-100 px-3 py-2 text-center text-xs font-medium text-amber-950">Test environment — synthetic data. No customer messaging.</div>}
        {children}
        <LoginReveal />
      </body>
    </html>
  );
}
