import { initializeApp, type FirebaseApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
} from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore';

import type { FirebaseConfig, LiveConfig } from '@/config/env';

export interface FirebaseServices {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  /** On the local emulators (`npm run dev:emulator`). */
  emulators?: boolean;
}

/** Where `npm run dev:emulator` serves them (ports in firebase.json). */
const EMULATOR_HOST = '127.0.0.1';
const AUTH_EMULATOR = `http://${EMULATOR_HOST}:9099`;
const FIRESTORE_EMULATOR_PORT = 8080;

/**
 * Browsers keep at most 6 connections per host, and each tab's Firestore
 * holds two or three open, so a third or fourth person in another tab would
 * wait forever. Each tab reaches the emulator under a name of its own
 * (`*.localhost` is always this machine), with connections of its own.
 */
function emulatorHostForTab(): string {
  try {
    const key = 'clube:emulador';
    const id = sessionStorage.getItem(key) ?? Math.random().toString(36).slice(2, 8);
    sessionStorage.setItem(key, id);
    return `aba-${id}.localhost`;
  } catch {
    return EMULATOR_HOST;
  }
}

export function initFirebase(
  config: FirebaseConfig,
  appCheckSiteKey: string | null,
  emulators = false,
): FirebaseServices {
  const app = initializeApp(config);

  // Google Cloud Fraud Defense (formerly reCAPTCHA Enterprise): the only
  // provider App Check still takes on the web; it needs no secret key.
  if (appCheckSiteKey) {
    initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey),
      isTokenAutoRefreshEnabled: true,
    });
  }

  const auth = initializeAuth(app, {
    // Stay signed in on this device until "Sair". On the emulators, each tab
    // keeps its own person instead, to play a round as several at once.
    persistence: emulators
      ? [browserSessionPersistence]
      : [indexedDBLocalPersistence, browserLocalPersistence],
    popupRedirectResolver: browserPopupRedirectResolver,
  });
  auth.languageCode = 'pt-BR';
  const db = getFirestore(app);

  if (emulators) {
    connectAuthEmulator(auth, AUTH_EMULATOR, { disableWarnings: true });
    connectFirestoreEmulator(db, emulatorHostForTab(), FIRESTORE_EMULATOR_PORT);
  }

  return { app, auth, db, emulators };
}

interface EmulatorCode {
  email?: string;
  requestType?: string;
  oobLink?: string;
}

/**
 * The emulators send no email: the sign-in link waits in the Auth emulator.
 * Opening it at once signs the person in, as the email link would.
 */
export async function openEmulatorSignInLink(app: FirebaseApp, email: string) {
  const projectId = app.options.projectId ?? '';
  const response = await fetch(`${AUTH_EMULATOR}/emulator/v1/projects/${projectId}/oobCodes`);
  const { oobCodes = [] } = (await response.json()) as { oobCodes?: EmulatorCode[] };
  const link = oobCodes
    .filter((code) => code.email === email && code.requestType === 'EMAIL_SIGNIN')
    .at(-1)?.oobLink;
  if (link) window.location.assign(link);
}

/**
 * On the emulators only: a second app on the real project, used by Gemini
 * alone. App Check runs in debug mode there, with the token registered in
 * the Firebase console (the site key accepts only the site's domain).
 */
export function initLiveApp(live: LiveConfig): FirebaseApp {
  // App Check reads this global when it starts; `true` prints a new token to the console.
  Object.assign(globalThis, { FIREBASE_APPCHECK_DEBUG_TOKEN: live.appCheckDebugToken ?? true });
  const app = initializeApp(live.firebase, 'projeto-real');
  initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(live.appCheckSiteKey),
    isTokenAutoRefreshEnabled: true,
  });
  return app;
}
