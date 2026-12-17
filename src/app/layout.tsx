import { Metadata } from "next";
import "./globals.css";
import { Providers } from "./providers";

export const metadata: Metadata = {
  metadataBase: new URL("https://transitdaemon.com"),
  applicationName: "transitdaemon",
  title: "transitdaemon | Realtime transit updates",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: "transitdaemon",
    title: "transitdaemon | Realtime transit updates",
    description: "Live transit arrivals for New York, Atlanta, Baltimore, Boston, Philadelphia, and Washington, DC. A little less waiting.",
    url: "/",
  },
  twitter: {
    card: "summary",
    title: "transitdaemon | Realtime transit updates",
    description: "Live transit arrivals for New York, Atlanta, Baltimore, Boston, Philadelphia, and Washington, DC.",
  },
  description: "Live transit arrivals for New York, Atlanta, Baltimore, Boston, Philadelphia, and Washington, DC. Choose your city, line, and station.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <Providers>
          { children }
        </Providers>
      </body>
    </html>
  );
}
