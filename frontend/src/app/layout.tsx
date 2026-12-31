import type { Metadata } from "next";
import { Fraunces, Noto_Sans_Ethiopic, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { PlatformStatusGate } from "@/components/platform/PlatformStatusGate";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { ConfirmProvider } from "@/contexts/ConfirmContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { VisitorChatbotWidget } from "@/components/common/VisitorChatbotWidget";
import { AutoScrollOnError } from "@/components/common/AutoScrollOnError";

// Fonts are downloaded at build time and served by this site, so a slow connection to
// Google never holds up a page.
const fraunces = Fraunces({ subsets: ["latin"], style: ["normal", "italic"], axes: ["opsz"], variable: "--font-fraunces", display: "swap", adjustFontFallback: false });
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta", display: "swap", adjustFontFallback: false });
const ethiopic = Noto_Sans_Ethiopic({ subsets: ["ethiopic"], variable: "--font-ethiopic", display: "swap", preload: false, adjustFontFallback: false });

export const metadata: Metadata = {
  title: "Adera — Digital Family Heritage & Memory Preservation Platform",
  description: "Preserve multi-generational family trees, biographical stories, historical timelines, and precious family memories.",
  icons: {
    icon: [
      { url: "/favicon.svg?v=3", type: "image/svg+xml" },
      { url: "/favicon.ico?v=3", sizes: "any" },
    ],
    shortcut: "/favicon.ico?v=3",
    apple: "/apple-icon.png?v=3",
  },
};

const THEME_INIT_SCRIPT = `
(function() {
  try {
    var pref = (localStorage.getItem('kinkeep_theme') || 'light').toLowerCase();
    var resolved = pref === 'dark' ? 'dark' : 'light';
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
    <html lang="en" className={`${fraunces.variable} ${jakarta.variable} ${ethiopic.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-ivory-100 text-charcoal-900 antialiased selection:bg-gold-500 selection:text-white transition-colors duration-150">
        <ThemeProvider>
          <LanguageProvider>
            <ConfirmProvider>
            <PlatformStatusGate>
              <AutoScrollOnError />
              {children}
              <VisitorChatbotWidget />
            </PlatformStatusGate>
            </ConfirmProvider>
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
