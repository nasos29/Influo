import type { Metadata } from "next";
import CollaborationsListingPage from "@/components/CollaborationsListingPage";
import { loadBrandCollaborationShowcases } from "@/lib/loadBrandCollaborationShowcases";
import { pageMetadata } from "@/lib/pageMetadata";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Brand & Creator Collaborations | Influo",
  description: "Recent completed brand-creator collaborations on Influo, with real videos and view counts.",
  path: "/en/collaborations",
  elPath: "/collaborations",
  enPath: "/en/collaborations",
  locale: "en_US",
});

export default async function CollaborationsPageEn() {
  const showcases = await loadBrandCollaborationShowcases();
  return <CollaborationsListingPage showcases={showcases} lang="en" />;
}
