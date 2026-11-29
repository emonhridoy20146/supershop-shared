/** Upload purposes and limits (docs/06-security.md §7), shared so the uploader checks the same. */
import { z } from "zod";

export const FILE_PURPOSES = ["business_logo", "document_attachment", "catalog_image"] as const;
export type FilePurpose = (typeof FILE_PURPOSES)[number];
export const filePurposeSchema = z.enum(FILE_PURPOSES, { error: "Unknown file purpose" });

const MB = 1024 * 1024;

export interface FilePurposeLimits {
  readonly label: string;
  readonly maxBytes: number;
  /** MIME types accepted on upload (verified by content, not by the name or the browser). */
  readonly accept: readonly string[];
  readonly visibility: "public" | "private";
}

export const FILE_PURPOSE_LIMITS: Readonly<Record<FilePurpose, FilePurposeLimits>> = {
  business_logo: {
    label: "Business logo",
    maxBytes: 5 * MB,
    accept: ["image/jpeg", "image/png", "image/webp"],
    visibility: "public",
  },
  document_attachment: {
    label: "Document attachment",
    maxBytes: 10 * MB,
    accept: ["application/pdf", "image/jpeg", "image/png"],
    visibility: "private",
  },
  /** Product photos and category pictures (CAT-07): public, re-encoded to WebP by the API. */
  catalog_image: {
    label: "Product or category image",
    maxBytes: 5 * MB,
    accept: ["image/jpeg", "image/png", "image/webp"],
    visibility: "public",
  },
};

export interface FileDto {
  readonly id: string;
  readonly url: string;
  readonly purpose: FilePurpose;
  readonly mime: string;
  readonly size: number;
  readonly width: number | null;
  readonly height: number | null;
  readonly originalName: string | null;
  readonly createdAt: string;
}
