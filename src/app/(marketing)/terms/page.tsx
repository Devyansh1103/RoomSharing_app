import type { Metadata } from "next";
import { LegalPlaceholder } from "@/features/legal/legal-placeholder";

export const metadata: Metadata = { title: "Terms of Use" };

export default function TermsPage() {
  return <LegalPlaceholder title="Terms of Use" />;
}
