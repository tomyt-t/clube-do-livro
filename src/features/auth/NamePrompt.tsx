import { useId, useState } from 'react';

import { useBackend } from '@/app/services';
import { Button } from '@/ui/Button';
import { describeError } from '@/ui/describe-error';
import { Notice } from '@/ui/Notice';

import styles from './NamePrompt.module.css';
import { useMember } from './session';

const NAME_LIMIT = 80;

/**
 * An account with no name (signed in by email link) shows as "Leitor" to the
 * club. Asked once here, the name goes on the account and on the member's
 * profile, so it stays from then on.
 */
export function NamePrompt() {
  const { auth, club } = useBackend();
  const { user } = useMember();
  const inputId = useId();
  const [name, setName] = useState('');
  const [state, setState] = useState<{ busy: boolean; error: string | null; saved: boolean }>({
    busy: false,
    error: null,
    saved: false,
  });
  if (user.name.trim() !== '' || state.saved) return null;
  const clean = name.trim().slice(0, NAME_LIMIT);

  const save = async () => {
    setState({ busy: true, error: null, saved: false });
    try {
      await auth.setDisplayName(clean);
      await club.saveProfile({ uid: user.uid, name: clean, photoURL: user.photoURL });
      setState({ busy: false, error: null, saved: true });
    } catch (error) {
      setState({ busy: false, error: describeError(error), saved: false });
    }
  };

  return (
    <form
      className={styles.prompt}
      onSubmit={(event) => {
        event.preventDefault();
        if (clean) void save();
      }}
    >
      <label htmlFor={inputId} className={styles.label}>
        Como você quer aparecer no clube?
      </label>
      <p className={styles.hint}>Por enquanto, o clube vê você como “Leitor”.</p>
      <div className={styles.row}>
        <input
          id={inputId}
          className={styles.input}
          autoComplete="name"
          maxLength={NAME_LIMIT}
          value={name}
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
        <Button type="submit" compact busy={state.busy} disabled={clean === ''}>
          Salvar
        </Button>
      </div>
      {state.error && <Notice tone="error">{state.error}</Notice>}
    </form>
  );
}
