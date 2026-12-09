import type { Metadata, Viewport } from "next";
import { Geist, JetBrains_Mono, Rajdhani } from "next/font/google";
import "./globals.css";
import { BottomNav } from "@/components/BottomNav";
import { DailyQuestPopup } from "@/components/DailyQuestPopup";
import { LevelUpOverlay } from "@/components/LevelUpOverlay";
import { MusicBar } from "@/components/music/MusicBar";
import { PenaltyScreen } from "@/components/PenaltyScreen";
import { RegisterServiceWorker } from "@/components/RegisterServiceWorker";
import { SupabaseGame } from "@/components/SupabaseGame";
import { THEME_BACKGROUND } from "@/lib/theme";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const jetbrains = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"] });
const rajdhani = Rajdhani({
  variable: "--font-rajdhani",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Solo Leveling System",
  description: "Daily quests for DSA, AI engineering, English, running and gym.",
  applicationName: "Solo Leveling System",
  appleWebApp: { capable: true, title: "System", statusBarStyle: "black-translucent" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: THEME_BACKGROUND,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${jetbrains.variable} ${rajdhani.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <SupabaseGame>
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-6 pb-[calc(68px+env(safe-area-inset-bottom)+24px)]">{children}</main>
        <MusicBar variant="floating" />
        <BottomNav />
        <LevelUpOverlay />
        <PenaltyScreen />
        <DailyQuestPopup />
        <RegisterServiceWorker />
        </SupabaseGame>
      </body>
    </html>
  );
}
