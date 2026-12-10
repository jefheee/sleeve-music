import type { Metadata } from "next";
import { DesignShowcase } from "@/components/design/DesignShowcase";

export const metadata: Metadata = {
  title: "Design System",
  description:
    "Hi-Fi Industrial + Editorial design system showcase for Sleeve.",
};

export default function DesignPage() {
  return <DesignShowcase />;
}
