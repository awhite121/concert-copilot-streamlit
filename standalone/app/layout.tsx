import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Encore AI — Find your next unforgettable show",
  description: "Discover concerts, save your favorite shows, and plan your night with Encore.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
