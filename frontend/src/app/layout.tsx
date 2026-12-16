import type { Metadata } from "next";
import "./globals.css";
import { PlatformStatusGate } from "@/components/platform/PlatformStatusGate";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { ThemeProvider } from "@/contexts/ThemeContext";

export const metadata: Metadata = {
  title: "KinKeep — Digital Family Heritage & Memory Preservation Platform",
  description: "Preserve multi-generational family trees, biographical stories, historical timelines, and precious family memories.",
};

const THEME_INIT_SCRIPT = `
(function() {
  try {
    var pref = (localStorage.getItem('kinkeep_theme') || 'light').toLowerCase();
    var resolved = pref === 'system'
      ? (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : (pref === 'dark' ? 'dark' : 'light');
    var root = document.documentElement;
    if (resolved === 'dark') {
      root.classList.add('dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      root.style.colorScheme = 'light';
    }
    root.dataset.theme = resolved;
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-ivory-100 text-charcoal-900 antialiased selection:bg-gold-500 selection:text-white transition-colors duration-150">
        <ThemeProvider>
          <LanguageProvider>
            <PlatformStatusGate>{children}</PlatformStatusGate>
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
