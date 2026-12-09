/** Upload purposes and limits (docs/06-security.md §7), shared so the uploader checks the same. */
import { z } from "zod";
import { FILE_PURPOSES } from "../constants/files";
export { FILE_PURPOSES, FILE_PURPOSE_LIMITS } from "../constants/files";
export type FilePurpose = (typeof FILE_PURPOSES)[number];
export const filePurposeSchema = z.enum(FILE_PURPOSES, { error: "Unknown file purpose" });

export interface FilePurposeLimits {
  readonly label: string;
  readonly maxBytes: number;
  /** MIME types accepted on upload (verified by content, not by the name or the browser). */
  readonly accept: readonly string[];
  readonly visibility: "public" | "private";
}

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
