import type { Metadata } from "next";
import DirectoryMain from "../../directory/DirectoryMain";
import { directoryEnMetadata } from "@/lib/directoryMetadata";

export const revalidate = 3600;

export const metadata: Metadata = directoryEnMetadata;

export default async function EnDirectoryPage() {
  return <DirectoryMain lang="en" />;
}