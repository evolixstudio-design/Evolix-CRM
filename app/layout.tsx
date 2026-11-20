import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Evolix — Digital Agency & Operating System",
  description: "Digital Services & Operating System for Evolix Agency",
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
      </body>
    </html>
  );
}
