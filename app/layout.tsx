import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Evolix — Digital Agency & Operating System",
  description: "Digital Services & Operating System for Evolix Agency",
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
                  var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
                  if (saved === 'dark' || (!saved && prefersDark)) {
                    document.documentElement.classList.add('dark');
                  } else {
                    document.documentElement.classList.remove('dark');
                  }
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body className="min-h-screen bg-[#faf9f5] dark:bg-[#0c0a09] text-stone-900 dark:text-stone-100 antialiased font-sans">
        {children}
      </body>
    </html>
  );
}
