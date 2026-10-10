import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";
import { getSession } from "@/lib/auth";
import SiteHeader from "@/components/SiteHeader";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const grotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-grotesk" });
const jbmono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jbmono" });

export const metadata: Metadata = {
  title: "Operation Aegis · BlocSoc IIT Delhi",
  description: "Design a secure, pipelined zero-knowledge-proof processor. A BlocSoc IIT Delhi hardware-security challenge.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  return (
    <html lang="en" className={`${inter.variable} ${grotesk.variable} ${jbmono.variable}`}>
      <body className="min-h-screen">
        <SiteHeader user={session ? { name: session.name, email: session.email } : null} />
        {children}
      </body>
    </html>
  );
}
