import { useEffect, useState } from 'react';
import { applyThemeCssVars } from '../config/themes';
import { gameService } from '../services/gameService';
import { GameBundle } from '../types/game';

export function useGame(gameId: string | null) {
  const [bundle, setBundle] = useState<GameBundle | null>(null);

  useEffect(() => {
    const unsub = gameService.subscribeGame(gameId, (next) => {
      applyThemeCssVars(next.config.theme);
      setBundle(next);
    });
    return () => unsub();
  }, [gameId]);

  return bundle;
}
