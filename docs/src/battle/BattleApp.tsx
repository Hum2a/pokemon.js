import { useEffect } from 'react';
import { BattleLobby } from './Lobby';
import { BattleRoom } from './Room';

/** Online battles: lobby at #/battle, rooms at #/battle/CODE (watch at #/battle/CODE/watch). */
export function BattleApp({
  code,
  watch = false,
  onClose,
}: {
  code: string | null;
  watch?: boolean;
  onClose: () => void;
}) {
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  return code ? (
    <BattleRoom key={code} code={code} watch={watch} onClose={onClose} />
  ) : (
    <BattleLobby onClose={onClose} />
  );
}
