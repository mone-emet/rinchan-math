import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "りんちゃんの算数教室",
  description: "4年生の基礎から5年生の応用まで、少しずつ身につく算数学習アプリ",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
