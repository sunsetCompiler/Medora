import type { Metadata } from "next";
import "./globals.css";

import { MedicationProvider } from "@/context/MedicationContext";

export const metadata: Metadata = {
  title: "Medora",
  description: "Helping people manage medications with confidence.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="bg-[#F5F5F3] text-neutral-900 antialiased">
        <MedicationProvider>
          {children}
        </MedicationProvider>
      </body>
    </html>
  );
}