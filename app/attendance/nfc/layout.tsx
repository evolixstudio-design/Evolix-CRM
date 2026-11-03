import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "NFC Smart Attendance | Evolix OS",
  description: "Touchless NDEF Smart Attendance Verification for Evolix OS",
  referrer: "no-referrer",
};

export default function NfcLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}

