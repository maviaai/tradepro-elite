import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useState } from "react";
import { AuthProvider } from "@/lib/auth/provider";
import { BootScreen } from "@/components/boot-screen";
import { PreviewHostBridge } from "@/components/preview-host-bridge";
import { Toaster } from "sonner";
import { queryClient } from "@/lib/query-client";
import { readLocalExperience } from "@/lib/experience";
import { isLocale, localeDir } from "@/lib/i18n";
import appCss from "../styles.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: "TradePro Elite" },
      {
        name: "description",
        content: "TradePro Elite is a paper trading desk for forex, gold, and silver with published market quotes and charts.",
      },
      { name: "theme-color", content: "#07080a" },
    ],
    links: [
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/__grok/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/__grok/icon-180.png" },
    ],
  }),
  component: () => (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var raw=localStorage.getItem("tpe-experience");var prefs=raw?JSON.parse(raw):{};if(prefs.locale==="ar"||prefs.locale==="ur")document.documentElement.dir="rtl";else if(prefs.locale)document.documentElement.dir="ltr";if(prefs.locale)document.documentElement.lang=prefs.locale;if(prefs.font)document.documentElement.dataset.font=prefs.font;if(prefs.density)document.documentElement.dataset.density=prefs.density;if(prefs.motion==="off")document.documentElement.classList.add("motion-off");if(localStorage.getItem("tpe-theme")==="light")document.documentElement.dataset.theme="light"}catch(e){}`,
          }}
        />
        <HeadContent />
      </head>
      <body>
        <QueryClientProvider client={queryClient}>
          <PreviewHostBridge />
          <LocaleSync />
          <AuthProvider>
            <BootScreen>
              <Outlet />
            </BootScreen>
          </AuthProvider>
          <ThemedToaster />
        </QueryClientProvider>
        <Scripts />
      </body>
    </html>
  ),
});

function LocaleSync() {
  useLayoutEffect(() => {
    const prefs = readLocalExperience();
    if (!prefs.locale || !isLocale(prefs.locale)) return;
    document.documentElement.lang = prefs.locale;
    document.documentElement.dir = localeDir(prefs.locale);
  }, []);
  return null;
}

function ThemedToaster() {
  const [theme, setTheme] = useState<"light" | "dark">("dark");
  useEffect(() => {
    const read = () => setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
    read();
    window.addEventListener("tpe-theme", read);
    return () => window.removeEventListener("tpe-theme", read);
  }, []);
  return <Toaster theme={theme} position="top-right" />;
}