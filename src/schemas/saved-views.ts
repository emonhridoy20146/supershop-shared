/**
 * Saved views of data tables (docs/05-design-system.md §6a): a named set of filters, columns,
 * sort and density for one screen, private to its owner or shared with every colleague.
 */
import { z } from "zod";
import { idSchema, ifUnmodifiedSinceSchema, textSchema } from "./common";
import { MAX_SAVED_VIEW_CONFIG_BYTES } from "../constants/saved-views";
export { MAX_SAVED_VIEWS_PER_SCREEN, MAX_SAVED_VIEW_CONFIG_BYTES } from "../constants/saved-views";

/** The screen a view belongs to, e.g. `products`, `purchase-orders`, `stock`. */
export const savedViewScreenSchema = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9]*(?:[-.][a-z0-9]+)*$/, {
    error: "Use lower-case letters, digits, dashes and dots",
  })
  .max(60);

/** The table state; its shape belongs to the web app and is stored as it is given. */
export const savedViewConfigSchema = z
  .record(z.string().max(60), z.json())
  .refine((config) => JSON.stringify(config).length <= MAX_SAVED_VIEW_CONFIG_BYTES, {
    error: "This view is too large to save",
  });

export const createSavedViewBodySchema = z.strictObject({
  id: idSchema,
  screen: savedViewScreenSchema,
  name: textSchema(60),
  config: savedViewConfigSchema,
  isShared: z.boolean().default(false),
});
export type CreateSavedViewBody = z.input<typeof createSavedViewBodySchema>;

export const updateSavedViewBodySchema = z
  .strictObject({
    name: textSchema(60).optional(),
    config: savedViewConfigSchema.optional(),
    isShared: z.boolean().optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => Object.keys(body).some((key) => key !== "ifUnmodifiedSince"), {
    error: "Nothing to change",
  });

export const savedViewListQuerySchema = z.strictObject({ screen: savedViewScreenSchema });

export interface SavedViewDto {
  readonly id: string;
  readonly screen: string;
  readonly name: string;
  readonly config: Readonly<Record<string, unknown>>;
  readonly isShared: boolean;
  /** Whether the caller owns the view (only the owner can change or delete it). */
  readonly isMine: boolean;
  readonly owner: { readonly id: string; readonly name: string };
  readonly createdAt: string;
  readonly updatedAt: string;
}
