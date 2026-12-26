import type { Metadata } from "next";
import DirectoryMain from "./DirectoryMain";
import { directoryElMetadata } from "@/lib/directoryMetadata";

export const revalidate = 3600;

export const metadata: Metadata = directoryElMetadata;

export default async function DirectoryPage() {
  return <DirectoryMain lang="el" />;
}