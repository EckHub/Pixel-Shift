import { GeistSans } from 'geist/font/sans'
import { GeistMono } from 'geist/font/mono'
import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Pixel Shift — Oyun Profili Yöneticisi',
  description: 'Oyunlarınız için ekran profillerini yönetin, favori oyunlarınızı düzenleyin ve tek tıkla başlatın.',
  applicationName: 'Pixel Shift',
  authors: [{ name: 'ELAR' }],
  creator: 'ELAR',
}

export const viewport: Viewport = {
  colorScheme: 'dark',
  themeColor: '#141b21',
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="tr" className="bg-background">
      <body className={`${GeistSans.variable} ${GeistMono.variable} antialiased`}>
        {children}
      </body>
    </html>
  )
}
