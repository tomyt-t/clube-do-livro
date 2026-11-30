import { useState } from 'react';

import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { Notice } from '@/ui/Notice';

import styles from './AdminPage.module.css';
import { useAction } from './use-admin';

export interface LineAction {
  label: string;
  /** Asked first when the action skips people who have not done their part. */
  confirm: { title: string; body: string } | null;
  run: () => Promise<unknown>;
  /** Shown but not available yet; the line's detail says why. */
  disabled?: boolean;
}

export interface LineView {
  headline: string;
  detail: string;
  action: LineAction | null;
}

/** Where something stands in one line, and the one thing the organizer can do about it. */
export function ActionLine({ view }: { view: LineView }) {
  const action = useAction();
  const [asking, setAsking] = useState(false);
  const step = view.action;

  const run = async () => {
    if (step && (await action.run(step.run))) setAsking(false);
  };

  return (
    <>
      <div className={styles.line}>
        <div>
          <p className={styles.headline}>{view.headline}</p>
          <p className={styles.detail}>{view.detail}</p>
        </div>
        {step && (
          <Button
            variant={step.confirm ? 'secondary' : 'primary'}
            compact
            disabled={step.disabled}
            busy={action.busy && !asking}
            onClick={() => {
              action.reset();
              if (step.confirm) setAsking(true);
              else void run();
            }}
          >
            {step.label}
          </Button>
        )}
      </div>
      {action.error && !asking && <Notice tone="error">{action.error}</Notice>}
      {step?.confirm && (
        <ConfirmDialog
          open={asking}
          title={step.confirm.title}
          confirmLabel={step.label}
          busy={action.busy}
          onConfirm={() => {
            void run();
          }}
          onCancel={() => {
            setAsking(false);
          }}
        >
          <p>{step.confirm.body}</p>
          {action.error && <Notice tone="error">{action.error}</Notice>}
        </ConfirmDialog>
      )}
    </>
  );
}
