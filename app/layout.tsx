import { Geist, Geist_Mono } from 'next/font/google'
import type { Metadata, Viewport } from 'next'
import './globals.css'

const geist = Geist({ subsets: ['latin'], variable: '--font-geist' })
const geistMono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono' })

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
      <body className={`${geist.variable} ${geistMono.variable} antialiased`}>
        {children}
      </body>
    </html>
  )
}
