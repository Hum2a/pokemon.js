import { useEffect } from 'react';
import { BattleLobby } from './Lobby';
import { BattleRoom } from './Room';

/** Online battles: lobby at #/battle, rooms at #/battle/CODE. */
export function BattleApp({ code, onClose }: { code: string | null; onClose: () => void }) {
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  return code ? <BattleRoom key={code} code={code} onClose={onClose} /> : <BattleLobby onClose={onClose} />;
}
