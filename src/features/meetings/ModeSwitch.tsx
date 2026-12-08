import { MEETING_MODES, type MeetingMode } from '@/domain/availability';
import { cx } from '@/ui/cx';

import { MODES } from './labels';
import styles from './ModeSwitch.module.css';

interface ModeSwitchProps {
  legend: string;
  mode: MeetingMode;
  onChange: (mode: MeetingMode) => void;
  className?: string;
}

/** In person or online: two halves of one control, the chosen one filled. */
export function ModeSwitch({ legend, mode, onChange, className }: ModeSwitchProps) {
  return (
    <fieldset className={cx(styles.switch, className)}>
      <legend className={styles.legend}>{legend}</legend>
      <div className={styles.segments}>
        {MEETING_MODES.map((each) => {
          const { label, Icon } = MODES[each];
          return (
            <button
              key={each}
              type="button"
              className={styles.segment}
              aria-pressed={mode === each}
              onClick={() => {
                if (mode !== each) onChange(each);
              }}
            >
              <Icon width={17} height={17} />
              {label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
