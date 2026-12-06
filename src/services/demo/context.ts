import type { PdfLanguage } from '@/domain/pdf';
import type { CycleId } from '@/domain/types';

import { BackendError } from '../backend';

import type { DemoPersona, DemoStore } from './state';

/** A reading's PDF as the demo keeps it: whole, beside the state (too big to copy with it). */
export interface DemoFile {
  id: string;
  bytes: Uint8Array;
}

export interface DemoContext {
  store: DemoStore;
  personas: readonly DemoPersona[];
  /** Artificial latency so loading states are visible in the demo. */
  latencyMs: number;
  /** The PDFs attached to readings, by cycle and language (see `fileKey`). */
  files: Map<string, DemoFile>;
}

/** Where `files` keeps a reading's PDF in a language: the Portuguese one by the cycle alone. */
export function fileKey(cycleId: CycleId, language: PdfLanguage): string {
  return language === 'pt' ? cycleId : `${cycleId}:${language}`;
}

export function pause(context: DemoContext): Promise<void> {
  if (context.latencyMs <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, context.latencyMs));
}

export function deny(): never {
  throw new BackendError('permission-denied', 'Permissão negada.');
}

export function personaByUid(context: DemoContext, uid: string | null): DemoPersona | null {
  return context.personas.find((persona) => persona.uid === uid) ?? null;
}

/** The signed-in persona, if it is on the allowlist. Mirrors `isMember()`. */
export function requireMember(context: DemoContext): DemoPersona {
  const persona = personaByUid(context, context.store.current.session);
  if (!persona || !(persona.email in context.store.current.allowlist)) deny();
  return persona;
}

/** Whether the signed-in persona organizes the club, without failing. */
export function isAdmin(context: DemoContext): boolean {
  const persona = personaByUid(context, context.store.current.session);
  return persona !== null && context.store.current.allowlist[persona.email]?.admin === true;
}

/** A member may take a step of the cycle once it is ready; the organizer always. */
export function allowWhen(context: DemoContext, ready: boolean) {
  requireMember(context);
  if (!ready && !isAdmin(context)) deny();
}

/** Mirrors `isAdmin()`. */
export function requireAdmin(context: DemoContext): DemoPersona {
  const persona = requireMember(context);
  if (context.store.current.allowlist[persona.email]?.admin !== true) deny();
  return persona;
}

export function requireSelf(context: DemoContext, uid: string): DemoPersona {
  const persona = requireMember(context);
  if (persona.uid !== uid) deny();
  return persona;
}
