import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { AuthProvider } from "@/lib/auth/provider";
import { BootScreen } from "@/components/boot-screen";
import { PreviewHostBridge } from "@/components/preview-host-bridge";
import { Toaster } from "sonner";
import appCss from "../styles.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "TradePro Elite" },
      {
        name: "description",
        content: "TradePro Elite is a paper trading desk for forex, gold, and silver with published market quotes and charts.",
      },
      { name: "theme-color", content: "#09090b" },
    ],
    links: [
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&family=Newsreader:opsz,wght@6..72,500;6..72,600&family=Outfit:wght@400;500;600&display=swap",
      },
      { rel: "manifest", href: "/__grok/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/__grok/icon-180.png" },
    ],
  }),
  component: () => (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var raw=localStorage.getItem("tpe-experience");var prefs=raw?JSON.parse(raw):{};if(prefs.locale==="ar"||prefs.locale==="ur")document.documentElement.dir="rtl";if(prefs.locale)document.documentElement.lang=prefs.locale;if(prefs.font)document.documentElement.dataset.font=prefs.font;if(prefs.density)document.documentElement.dataset.density=prefs.density;if(prefs.motion==="off")document.documentElement.classList.add("motion-off");if(localStorage.getItem("tpe-theme")==="light")document.documentElement.dataset.theme="light"}catch(e){}`,
          }}
        />
        <HeadContent />
      </head>
      <body>
        <PreviewHostBridge />
        <AuthProvider>
          <BootScreen>
            <Outlet />
          </BootScreen>
        </AuthProvider>
        <Toaster theme="dark" position="top-right" />
        <Scripts />
      </body>
    </html>
  ),
});
