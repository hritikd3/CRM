import "./globals.css";
import { TopLoader, Toaster } from "@/components/Feedback";
import DevtoolsGuard from "@/components/DevtoolsGuard";

export const metadata = {
  title: process.env.NEXT_PUBLIC_APP_NAME || "Lead Desk",
  description: "Simple CRM for Meta leads",
};
export const viewport = { width: "device-width", initialScale: 1, themeColor: "#4f46e5" };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="min-h-dvh font-sans">
        <DevtoolsGuard />
        <TopLoader />
        {children}
        <Toaster />
      </body>
    </html>
  );
}
