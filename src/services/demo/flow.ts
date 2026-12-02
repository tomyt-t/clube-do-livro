import { isPastDeadline } from '@/domain/cycle';
import { cycleIdFor, everyone } from '@/domain/flow';
import { votingDeadlineFor } from '@/domain/schedule';
import { isLetGoSettled, isReviewClear, openingResults } from '@/domain/review';
import { decide } from '@/domain/tally';
import type { Cycle, VoteResults } from '@/domain/types';

import type { DeclareWinnerInput, FlowPort } from '../backend';

import { allowWhen, deny, isAdmin, pause, requireMember, type DemoContext } from './context';
import { cycleIn } from './cycles';
import { dropExpiredPdf } from './pdf';
import { readingSteps } from './reading';
import { isFullBallot, reviewSteps } from './review';

/** Mirrors `firestore.rules`: a member may take a step once it is ready; the organizer always. */

/** The declared winner and method must be what the club's rule gives. */
function isEarned(cycle: Cycle, results: VoteResults, input: DeclareWinnerInput): boolean {
  const seed = cycle.votingClosedAt?.getTime() ?? 0;
  const decision = decide(cycle.options, results, seed);
  return (
    decision.nominationId === input.nominationId &&
    decision.method === input.method &&
    decision.drawnFrom.join() === input.drawnFrom.join()
  );
}

export function createDemoFlow(context: DemoContext): FlowPort {
  const { store } = context;
  const members = () => store.current.settings.members;

  return {
    ...reviewSteps(context, members),
    ...readingSteps(context, members),
    dropReadingPdf: dropExpiredPdf(context),

    startVoting: async ({ cycleId, options, opening, votingDeadline }) => {
      await pause(context);
      const cycle = cycleIn(store.current, cycleId, 'nominating');
      allowWhen(context, isReviewClear(cycle.review));
      if (!isLetGoSettled(cycle)) deny();
      // Members open the vote with the calendar's deadline; the organizer may set any.
      const due = cycle.nominationDeadline;
      const expected = due ? votingDeadlineFor(due).getTime() : null;
      if (!isAdmin(context) && (votingDeadline?.getTime() ?? null) !== expected) deny();
      const exact =
        JSON.stringify(opening) === JSON.stringify(openingResults(options, cycle.merged));
      if (options.length === 0 || !isFullBallot(cycle, options) || !exact) deny();
      store.update((state) => {
        Object.assign(cycleIn(state, cycleId, 'nominating'), {
          status: 'voting',
          options: [...options],
          ballots: 0,
          votingOpenedAt: new Date(),
          votingDeadline,
        });
        state.tallies[cycleId] = structuredClone(opening);
      });
    },

    closeVoting: async (cycleId) => {
      await pause(context);
      const cycle = cycleIn(store.current, cycleId, 'voting');
      const closed =
        everyone(cycle.ballots, members()) ||
        cycle.options.length === 1 ||
        isPastDeadline(cycle.votingDeadline);
      allowWhen(context, closed);
      store.update((state) => {
        Object.assign(cycleIn(state, cycleId, 'voting'), {
          status: 'tallying',
          votingClosedAt: new Date(),
        });
      });
    },

    readResults: async (cycleId) => {
      await pause(context);
      requireMember(context);
      const status = store.current.cycles[cycleId]?.status;
      if (!status || status === 'nominating' || status === 'voting') deny();
      return structuredClone(store.current.tallies[cycleId] ?? deny());
    },

    declareWinner: async (input) => {
      await pause(context);
      requireMember(context);
      const cycle = cycleIn(store.current, input.cycleId, 'tallying');
      const results = store.current.tallies[input.cycleId] ?? deny();
      if (!isEarned(cycle, results, input)) deny();
      // Mirrors `replacesBookBefore`: the book being read ends as the winner starts.
      const before = store.current.cycles[cycleIdFor(cycle.number - 1)];
      const reading = before?.status === 'reading' ? before.id : null;
      if (input.replaces !== reading || before?.status === 'upcoming') deny();
      store.update((state) => {
        const { nominationId, book, method, drawnFrom } = input;
        const now = new Date();
        Object.assign(cycleIn(state, input.cycleId, 'tallying'), {
          winner: { nominationId, book, method, decidedAt: now, drawnFrom: [...drawnFrom] },
          results: structuredClone(results),
          status: 'reading',
          readingStartedAt: now,
        });
        if (reading) {
          Object.assign(cycleIn(state, reading, 'reading'), {
            status: 'finished',
            finishedAt: now,
          });
        }
      });
    },
  };
}
