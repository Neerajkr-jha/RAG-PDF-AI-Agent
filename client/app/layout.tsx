import type { Metadata } from "next";
import {
  ClerkProvider,
  Show,
  SignUp,
} from "@clerk/nextjs";
import { Geist, Geist_Mono } from "next/font/google";
// @ts-ignore: Allow importing CSS modules in this Next.js project without local type declarations
import "./globals.css";
import "./workspace.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ReadMe · PDF chat",
  description: "Ask questions and explore your PDFs with page references.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <ClerkProvider>
          <Show when="signed-out">
            <section className="bg-[#121316] min-h-screen w-screen flex items-center justify-center">
              <SignUp routing="hash" />
            </section>
          </Show>
          <Show when="signed-in">
            {children}
          </Show>
        </ClerkProvider>
      </body>
    </html>
  );
}
