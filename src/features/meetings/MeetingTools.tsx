import { useId } from 'react';

import type { AvailabilitySlot } from '@/domain/availability';
import { Button } from '@/ui/Button';
import { cx } from '@/ui/cx';
import { CheckIcon } from '@/ui/icons';

import { dayName, MODES, spanOf } from './labels';
import styles from './Meetings.module.css';
import type { SaveState } from './use-availability';

interface SaveStatusProps {
  state: SaveState;
  onRetry: () => void;
}

/** Whether the member's times reached everyone else: saving, saved, or why not. */
export function SaveStatus({ state, onRetry }: SaveStatusProps) {
  return (
    <div className={cx(styles.status, state.status === 'error' && styles.failed)} role="status">
      {state.status === 'saving' && <span>Salvando…</span>}
      {state.status === 'saved' && (
        <span className={styles.saved}>
          <CheckIcon width={16} height={16} />
          Salvo
        </span>
      )}
      {state.status === 'error' && (
        <>
          <span>Não foi possível salvar. {state.message}</span>
          <Button variant="quiet" compact onClick={onRetry}>
            Tentar de novo
          </Button>
        </>
      )}
    </div>
  );
}

/** What the colours and patterns of the week mean. */
export function Legend() {
  return (
    <ul className={styles.legend}>
      <li>
        <span className={cx(styles.swatch, styles.swatchPresencial)} />
        Você, presencial
      </li>
      <li>
        <span className={cx(styles.swatch, styles.swatchOnline)} />
        Você, online
      </li>
      <li>
        <span className={cx(styles.swatch, styles.swatchOthers)} />
        Outras pessoas: quanto mais verde, mais gente
      </li>
      <li>
        <span className={cx(styles.swatch, styles.swatchPast)} />
        Já passou
      </li>
    </ul>
  );
}

interface OwnSlotsProps {
  slots: readonly AvailabilitySlot[];
  /** False when no hour is left free to add. */
  canAdd: boolean;
  onAdd: () => void;
  onOpen: (index: number) => void;
}

/** The member's times as a list: another way in, for keyboards, screen readers and precision. */
export function OwnSlots({ slots, canAdd, onAdd, onOpen }: OwnSlotsProps) {
  const titleId = useId();
  return (
    <section className={styles.own} aria-labelledby={titleId}>
      <div className={styles.ownHead}>
        <h3 id={titleId} className={styles.ownTitle}>
          Seus horários
        </h3>
        <Button variant="secondary" compact onClick={onAdd} disabled={!canAdd}>
          Adicionar horário
        </Button>
      </div>
      {slots.length === 0 ? (
        <p className={styles.quiet}>Você ainda não marcou nenhum horário.</p>
      ) : (
        <ul className={styles.ownList}>
          {slots.map((slot, index) => {
            const { label, Icon } = MODES[slot.mode];
            return (
              <li key={`${String(slot.day)}-${String(slot.start)}`}>
                <button
                  type="button"
                  className={styles.ownItem}
                  onClick={() => {
                    onOpen(index);
                  }}
                >
                  <Icon className={styles.ownIcon} />
                  <span className={styles.ownDay}>{dayName(slot.day)}</span>
                  <span className={styles.ownTime}>{spanOf(slot)}</span>
                  <span className={styles.ownMode}>{label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
