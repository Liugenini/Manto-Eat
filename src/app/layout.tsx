import type { Metadata } from 'next';
import localFont from 'next/font/local';
import '@fontsource-variable/noto-sans-sc';
import '@fontsource-variable/chiron-goround-tc';
import './globals.css';
const homePixel=localFont({src:'../../public/fonts/home-pixel.woff2',display:'swap',preload:true,variable:'--font-home-pixel'});
export const metadata:Metadata={title:'Manto Eat · 馒头恰饭',description:'告诉我们你的预算和饮食目标，把一周的饭安排好。'};
export default function RootLayout({children}:{children:React.ReactNode}) {return <html lang="zh-CN"><body className={homePixel.variable}>{children}</body></html>;}
