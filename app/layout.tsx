import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import './globals.css'

// Both are variable fonts kept in the project: a build must not depend on Google Fonts being reachable.
const playfair = localFont({
  src: './fonts/playfair-display-latin.woff2',
  variable: '--font-display',
  weight: '600 800',
  display: 'swap',
  adjustFontFallback: 'Times New Roman',
})

const inter = localFont({
  src: './fonts/inter-latin.woff2',
  variable: '--font-body',
  weight: '100 900',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'Stammtisch Schnauz',
  description: 'Schnauz Runden-Tracker für den Stammtisch',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Schnauz',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: '#F4ECDA',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="de" className={`${playfair.variable} ${inter.variable}`}>
      <body>{children}</body>
    </html>
  )
}
