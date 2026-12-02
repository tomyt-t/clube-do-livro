import type { FlowPort } from '../backend';

import type { FirebaseServices } from './app';
import { guard } from './errors';
import {
  closeVoting,
  declareStoredWinner,
  finishAndOpenNext,
  openRound,
  finishReading,
  readResults,
  recordReview,
  startReading,
  startReview,
  startVoting,
} from './flow-writes';
import { dropReadingPdf } from './pdf-writes';

export function createFirebaseFlow({ db }: FirebaseServices): FlowPort {
  return {
    startReview: (cycleId) => guard(startReview(db, cycleId)),
    recordReview: (cycleId, groups) => guard(recordReview(db, cycleId, groups)),
    startVoting: (input) => guard(startVoting(db, input)),
    closeVoting: (cycleId) => guard(closeVoting(db, cycleId)),
    readResults: (cycleId) => guard(readResults(db, cycleId)),
    declareWinner: (input) => guard(declareStoredWinner(db, input)),
    openRound: (input) => guard(openRound(db, input)),
    finishAndOpenNext: (input) => guard(finishAndOpenNext(db, input)),
    finishReading: (input) => guard(finishReading(db, input)),
    startReading: (cycleId) => guard(startReading(db, cycleId)),
    dropReadingPdf: (cycleId) => guard(dropReadingPdf(db, cycleId)),
  };
}
