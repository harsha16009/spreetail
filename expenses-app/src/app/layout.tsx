import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { UserProvider } from "./context/UserContext";
import UserSwitcher from "./components/UserSwitcher";
import Link from "next/link";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "SplitEase",
  description: "Shared expenses made easy",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-gray-50 min-h-screen text-gray-900`}
      >
        <UserProvider>
          <nav className="bg-white border-b border-gray-200 sticky top-0 z-10">
            <div className="max-w-5xl mx-auto px-6 py-4 flex justify-between items-center">
              <Link href="/" className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-indigo-600 to-violet-600">
                SplitEase
              </Link>
              <div className="flex items-center gap-6">
                <Link href="/report" className="text-sm font-medium text-gray-600 hover:text-indigo-600 transition-colors">Import Report</Link>
                <UserSwitcher />
              </div>
            </div>
          </nav>
          <main className="max-w-5xl mx-auto px-6 py-8">
            {children}
          </main>
        </UserProvider>
      </body>
    </html>
  );
}
