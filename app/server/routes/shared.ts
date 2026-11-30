/** Types and helpers shared by the PdM route modules. */
import type { Application, Response } from 'express';

// ---------------------------------------------------------------------------
// Types for the AppKit plugins this module uses
// ---------------------------------------------------------------------------

interface ServingResponse {
  ok?: boolean;
  data?: {
    // `content` is a string for instruct models; reasoning models return an array of parts
    choices?: Array<{ message?: { content?: string | Array<{ type?: string; text?: string }> } }>;
  };
}

interface GenieAttachment {
  text?: { content?: string };
  query?: { description?: string; query?: string };
}

interface GenieEvent {
  type?: string;
  message?: { content?: string; attachments?: GenieAttachment[] };
  data?: { manifest?: { schema?: { columns?: Array<{ name?: string }> } }; result?: { data_array?: unknown[][] } };
  [key: string]: unknown;
}

export const PRIORITIES = ['critical', 'high', 'medium', 'low'] as const;
export type Priority = (typeof PRIORITIES)[number];

export interface PdmAppKit {
  lakebase: { query(text: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> };
  serving: (alias: string) => { invoke: (body: unknown) => Promise<ServingResponse> };
  genie: { sendMessage(alias: string, content: string): AsyncIterable<GenieEvent> };
  server: { extend(fn: (app: Application) => void): void };
}

/** Log the real error server-side, return a generic message to the browser. */
export function fail(res: Response, what: string, err: unknown) {
  console.error(`Failed to ${what}:`, err);
  res.status(500).json({ error: `Failed to ${what}` });
}

/** Map the ML failure probability to the priority used for work orders. */
export function urgencyFor(failureProb: number): Priority {
  if (failureProb > 0.7) return 'critical';
  if (failureProb > 0.5) return 'high';
  if (failureProb > 0.3) return 'medium';
  return 'low';
}
