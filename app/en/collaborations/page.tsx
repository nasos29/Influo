import type { Metadata } from "next";
import CollaborationsListingPage from "@/components/CollaborationsListingPage";
import { loadBrandCollaborationShowcases } from "@/lib/loadBrandCollaborationShowcases";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Collaborations | Influo",
  description: "Recent completed brand–creator collaborations on Influo.",
};

export default async function CollaborationsPageEn() {
  const showcases = await loadBrandCollaborationShowcases();
  return <CollaborationsListingPage showcases={showcases} lang="en" />;
}
