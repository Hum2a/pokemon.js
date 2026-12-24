import { useEffect, useMemo, useRef, useState } from 'react';
import { battleOutcome, type BattleState } from '../protocol';
import { clampMusicVolume, readMusicSettings, saveMusicSettings, type MusicSettings } from '../shared';
import { BattleMusic } from './player';
import { BUILTIN_TRACKS, loadMusicManifest, type FileMusicTrack, type MusicTrack } from './tracks';

export interface LocalMusicFile {
  name: string;
  url: string;
}

export interface UseBattleMusicArgs {
  active: boolean;
  state: BattleState;
}

export function useBattleMusic({ active, state }: UseBattleMusicArgs) {
  const [settings, setSettings] = useState<MusicSettings>(readMusicSettings);
  const [manifestTracks, setManifestTracks] = useState<FileMusicTrack[]>([]);
  const [localTrack, setLocalTrack] = useState<LocalMusicFile | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [needsGesture, setNeedsGesture] = useState(false);
  const player = useMemo(() => new BattleMusic(), []);
  const localUrlRef = useRef<string | null>(null);

  useEffect(() => {
    let live = true;
    loadMusicManifest()
      .then((result) => {
        if (live) setManifestTracks(result.tracks);
        if (result.errors.length) {
          console.warn('[battle music] public/music/tracks.json:', result.errors.join(' '));
        }
      })
      .catch(() => {
        /* built-in tracks still work without a manifest */
      });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => () => player.dispose(), [player]);
  useEffect(
    () => () => {
      if (localUrlRef.current) URL.revokeObjectURL(localUrlRef.current);
    },
    [],
  );

  const tracks = useMemo<MusicTrack[]>(() => [...BUILTIN_TRACKS, ...manifestTracks], [manifestTracks]);
  const selectedTrack = useMemo(
    () => tracks.find((track) => track.id === settings.trackId) ?? BUILTIN_TRACKS[0],
    [tracks, settings.trackId],
  );
  const source = useMemo<MusicTrack>(() => {
    if (localTrack) {
      return {
        kind: 'file',
        id: 'local',
        title: localTrack.name,
        artist: 'Local file',
        source: 'Never uploaded',
        url: localTrack.url,
        volume: 1,
      };
    }
    return selectedTrack;
  }, [localTrack, selectedTrack]);

  useEffect(() => {
    player.setVolume(settings.volume);
  }, [player, settings.volume]);

  const sourceKey = source.kind === 'builtin' ? `builtin:${source.id}` : `file:${source.url}:${source.volume}`;
  const finished = state.finished;
  const outcome = battleOutcome(state);
  const battleId = state.battleId;

  useEffect(() => {
    if (!active || !settings.enabled) {
      player.pause();
      setNeedsGesture(false);
      return;
    }
    let cancelled = false;
    let cleanupRetry: (() => void) | undefined;
    const attempt = async (): Promise<boolean> => {
      if (finished) {
        if (source.kind === 'builtin') return await player.playJingle(outcome ?? 'tie');
        return await player.playFile(source.url, source.volume);
      }
      if (source.kind === 'builtin') return await player.playBuiltin(source.id);
      return await player.playFile(source.url, source.volume);
    };
    attempt()
      .then((ok) => {
        if (cancelled) return;
        if (ok) {
          setNeedsGesture(false);
          return;
        }
        setNeedsGesture(true);
        const retry = () => {
          if (cancelled) return;
          void attempt().then((ok2) => {
            if (!cancelled && ok2) {
              setNeedsGesture(false);
              cleanupRetry?.();
            }
          });
        };
        window.addEventListener('pointerdown', retry);
        window.addEventListener('keydown', retry);
        cleanupRetry = () => {
          window.removeEventListener('pointerdown', retry);
          window.removeEventListener('keydown', retry);
        };
      })
      .catch(() => {
        if (!cancelled) setNeedsGesture(true);
      });
    return () => {
      cancelled = true;
      cleanupRetry?.();
    };
  }, [player, active, settings.enabled, sourceKey, source, finished, outcome, battleId]);

  const patchSettings = (patch: Partial<MusicSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveMusicSettings(next);
  };

  const toggleEnabled = () => patchSettings({ enabled: !settings.enabled });
  const setVolume = (volume: number) => patchSettings({ volume: clampMusicVolume(volume) });

  const clearLocalTrack = () => {
    if (localUrlRef.current) {
      URL.revokeObjectURL(localUrlRef.current);
      localUrlRef.current = null;
    }
    setLocalTrack(null);
  };

  const chooseLocalFile = (file: File) => {
    if (localUrlRef.current) URL.revokeObjectURL(localUrlRef.current);
    const url = URL.createObjectURL(file);
    localUrlRef.current = url;
    setLocalTrack({ name: file.name, url });
  };

  const selectTrack = (id: string) => {
    if (localTrack) clearLocalTrack();
    patchSettings({ trackId: id });
  };

  return {
    panelOpen,
    togglePanel: () => setPanelOpen((open) => !open),
    closePanel: () => setPanelOpen(false),
    enabled: settings.enabled,
    volume: settings.volume,
    toggleEnabled,
    setVolume,
    tracks,
    activeTrackId: source.id,
    localTrack,
    chooseLocalFile,
    clearLocalTrack,
    selectTrack,
    needsGesture,
  };
}
