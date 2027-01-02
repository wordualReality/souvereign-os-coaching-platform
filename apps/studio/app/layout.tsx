import { Suspense } from "react";
import { Laden } from "./Laden";
import "./globals.css";

export const metadata = { title: "Arcava Studio" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="de">
      <body><Suspense fallback={null}><Laden /></Suspense>{children}</body>
    </html>
  );
}
