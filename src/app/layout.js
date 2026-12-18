import {
  Alexandria,
  Geist_Mono,
  Host_Grotesk,
  Readex_Pro,
} from "next/font/google";
import "./globals.css";
import { LocaleProvider } from "@/components/locale-provider";
import { ThemeProvider } from "@/components/theme-provider";
import { AuthProvider } from "@/components/auth/auth-provider";
import { defaultLocale, localeDirections } from "@/lib/i18n/config";

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Host Grotesk: English. Readex Pro: Arabic body. Alexandria: Arabic display headings.
// The Arabic fonts preload only their Arabic subset. globals.css orders the stacks so
// Arabic glyphs in English pages reach Readex Pro / Alexandria, not the Arial fallback.
const hostGrotesk = Host_Grotesk({
  variable: "--font-host-grotesk",
  subsets: ["latin"],
});
const readexPro = Readex_Pro({
  variable: "--font-readex-pro",
  subsets: ["arabic"],
});
// Headings only, so it is not preloaded on every route.
const alexandria = Alexandria({
  variable: "--font-alexandria",
  subsets: ["arabic"],
  preload: false,
});
const fontVariables = [geistMono, hostGrotesk, readexPro, alexandria]
  .map((font) => font.variable)
  .join(" ");

export const metadata = {
  title: "SANAD",
  description: "SANAD learning management system",
};

const THEME_INIT_SCRIPT = `
  (function () {
    try {
      var stored = localStorage.getItem("sanad-theme");
      var theme = stored || (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
      if (theme === "dark") document.documentElement.classList.add("dark");
    } catch (e) {}
  })();
`;

export default function RootLayout({ children }) {
  return (
    <html
      lang={defaultLocale}
      dir={localeDirections[defaultLocale]}
      className={`${fontVariables} h-full antialiased`}
      // THEME_INIT_SCRIPT below adds the `dark` class to this element before
      // React hydrates, so its class list intentionally differs from what the
      // server rendered. This is the only element that mismatch applies to.
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col" suppressHydrationWarning>
        <ThemeProvider>
          <LocaleProvider>
            <AuthProvider>{children}</AuthProvider>
          </LocaleProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
