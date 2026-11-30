import type { Backend } from '../backend';

import { exactChecker } from '../duplicates/same-title';

import { createDemoAdmin } from './admin';
import { createDemoAuth, type DemoAuthPort } from './auth';
import { createDemoClub } from './club';
import type { DemoContext } from './context';
import { createDemoFlow } from './flow';
import { DEMO_ADMIN, DEMO_PERSONAS, createDemoState } from './seed';
import type { DemoScenario } from './scenarios';
import { DemoStore, type DemoPersona, type DemoState } from './state';

export interface DemoBackend extends Backend {
  kind: 'demo';
  auth: DemoAuthPort;
  personas: readonly DemoPersona[];
  /** Puts the current cycle at another stage; whoever is signed in stays. */
  loadScenario(scenario: DemoScenario): void;
}

interface DemoOptions {
  state?: DemoState;
  latencyMs?: number;
}

/**
 * A complete in-memory club for `npm run dev:demo` and for tests. It enforces
 * the same rules as `firestore.rules`, so the UI meets the same errors.
 * Data resets when the page reloads.
 */
export function createDemoBackend(options: DemoOptions = {}): DemoBackend {
  const context: DemoContext = {
    store: new DemoStore(options.state ?? createDemoState()),
    personas: DEMO_PERSONAS,
    latencyMs: options.latencyMs ?? 0,
    files: new Map(),
  };
  return {
    kind: 'demo',
    auth: createDemoAuth(context, DEMO_ADMIN),
    club: createDemoClub(context),
    flow: createDemoFlow(context),
    admin: createDemoAdmin(context),
    checker: exactChecker,
    // No model in the demo: a stand-in that shows where the translation goes.
    translator: {
      translate: (text) => Promise.resolve(`(Tradução de demonstração) ${text}`),
    },
    personas: DEMO_PERSONAS,
    loadScenario: (scenario) => {
      context.files.clear();
      context.store.update((draft) => {
        Object.assign(draft, createDemoState(new Date(), scenario), { session: draft.session });
      });
    },
  };
}

export { createDemoState, createEmptyDemoState, DEMO_ADMIN, DEMO_PERSONAS } from './seed';
export { DEMO_SCENARIOS, type DemoScenario } from './scenarios';
export type { DemoPersona, DemoState } from './state';
