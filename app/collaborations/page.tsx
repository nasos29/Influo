import type { Metadata } from "next";
import CollaborationsListingPage from "@/components/CollaborationsListingPage";
import { loadBrandCollaborationShowcases } from "@/lib/loadBrandCollaborationShowcases";
import { pageMetadata } from "@/lib/pageMetadata";

export const runtime = "nodejs";
/** Runtime fetch — build cannot reach internal Supabase; avoid baking an empty list at build time. */
export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Συνεργασίες Brands & Creators | Influo",
  description: "Πρόσφατες ολοκληρωμένες συνεργασίες brands και creators στο Influo, με πραγματικά βίντεο και προβολές.",
  path: "/collaborations",
  enPath: "/en/collaborations",
});

export default async function CollaborationsPage() {
  const showcases = await loadBrandCollaborationShowcases();
  return <CollaborationsListingPage showcases={showcases} lang="el" />;
}
