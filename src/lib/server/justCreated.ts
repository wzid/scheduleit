import type { events } from '$lib/db/schema';

/**
 * Events being created by this very process, until their page data has been made (a moment later,
 * in the same request). The event page's load uses them instead of asking the database for a row
 * that was just written. Nobody can have answered yet.
 */
export const justCreated = new Map<string, typeof events.$inferSelect>();
