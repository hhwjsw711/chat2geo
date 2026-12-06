import localFont from "next/font/local";
import Link from "next/link";
import type { Metadata } from "next";
import "../styles/tailwind-theme.css";
import "../styles/georetina-tokens.css";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
});

export const metadata: Metadata = {
  title: "Page Not Found - Chat2Geo",
  description: "The page you're looking for could not be found.",
  robots: { index: false, follow: true },
};

export default function GlobalNotFound() {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className={`${geistSans.variable} ${geistMono.variable} font-sans`}>
        <div className="relative flex min-h-screen w-full flex-col bg-neutral-950">
          <div className="flex flex-1 items-center justify-center px-6 py-12 sm:px-12 lg:px-24">
            <div className="grid w-full max-w-7xl grid-cols-1 gap-12 lg:grid-cols-2 lg:gap-24">
              <div className="flex flex-col justify-center space-y-16">
                <div className="relative pb-4">
                  <span className="inline-flex items-center gap-2.5 text-lg font-semibold tracking-tight text-neutral-200">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/images/logo_chat2geo.svg"
                      alt="Chat2Geo"
                      width={32}
                      height={26}
                      className="h-6 w-auto"
                    />
                    Chat2Geo
                  </span>
                  <div className="absolute bottom-0 left-0 right-[70%] h-px bg-linear-to-r from-blue-500/40 via-emerald-500/30 to-transparent" />
                </div>

                <div className="space-y-8">
                  <div className="space-y-2">
                    <p className="text-8xl font-bold tracking-tighter text-neutral-700 sm:text-9xl">
                      404
                    </p>
                    <h1 className="text-4xl font-medium tracking-tighter text-white sm:text-5xl md:text-6xl">
                      Lost in the map.
                    </h1>
                  </div>
                  <p className="max-w-xl text-xl font-light leading-relaxed text-neutral-400 sm:text-2xl">
                    The coordinates you&apos;re looking for don&apos;t exist on our map. Let&apos;s get you back on track.
                  </p>
                </div>

                <div className="flex gap-4">
                  <Link
                    href="/"
                    className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-sm text-sm font-medium transition-colors focus:outline-none focus-visible:outline-none disabled:pointer-events-none disabled:opacity-30 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 border bg-transparent h-11 px-8 border-neutral-700 text-neutral-200 hover:bg-neutral-800 hover:text-white"
                  >
                    Return Home
                  </Link>
                </div>
              </div>

              <div className="relative hidden h-125 w-full items-center justify-center lg:flex">
                <div className="relative">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width={24}
                    height={24}
                    viewBox="0 0 24 24"
                    fill="none"
                    color="currentColor"
                    className="h-64 w-64 animate-float text-neutral-800"
                    strokeWidth={0.25}
                    stroke="currentColor"
                  >
                    <path
                      d="M7.5 8C6.95863 8.1281 6.49932 8.14239 5.99268 8.45891C5.07234 9.03388 4.85108 9.71674 5.08821 10.7612C5.94028 14.5139 9.48599 18.0596 13.2388 18.9117C14.2834 19.1489 14.9661 18.928 15.5416 18.0077C15.8411 17.5288 15.8716 17.0081 16 16.5"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={0.25}
                    />
                    <path
                      d="M12 7.79915C12.1776 7.77794 12.3182 7.74034 12.4295 7.68235C13.3997 7.17686 13.9291 5.53361 14.4498 4.60009C14.9311 3.73715 15.1718 3.30567 15.7379 3.10227C16.3041 2.89888 16.6448 3.02205 17.3262 3.26839C18.9197 3.8445 20.1555 5.08032 20.7316 6.6738C20.9779 7.35521 21.1011 7.69591 20.8977 8.26204C20.6943 8.82817 20.2628 9.06884 19.3999 9.55018C18.4608 10.074 16.7954 10.6108 16.2905 11.5898C16.2345 11.6983 16.1978 11.8327 16.1769 12"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={0.25}
                    />
                    <path
                      d="M3 21L8 16"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={0.25}
                    />
                    <path
                      d="M3 3L21 21"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={0.25}
                    />
                  </svg>
                  <div className="absolute inset-0 h-64 w-64 animate-pulse-slow rounded-full bg-blue-500/5 blur-3xl" />
                </div>
              </div>
            </div>
          </div>

          <div className="relative w-full px-6 py-6 sm:px-12 lg:px-24">
            <div className="absolute left-[15%] right-[15%] top-0 h-px bg-linear-to-r from-transparent via-blue-500/30 to-transparent" />
            <div className="absolute left-[15%] right-[15%] top-0 h-px bg-linear-to-r from-transparent via-emerald-500/20 to-transparent blur-[0.5px]" />
            <div className="mx-auto max-w-7xl">
              <p className="text-center text-sm text-neutral-600">
                © {new Date().getFullYear()} Chat2Geo. All rights reserved.
              </p>
            </div>
          </div>
        </div>
      </body>
    </html>
  );
}
