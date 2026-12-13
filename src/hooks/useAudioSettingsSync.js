import { useEffect } from 'react';
import { useSettingsStore } from '../store/useSettingsStore';
import { audio } from '../systems/AudioSystem';
import { input } from '../systems/InputSystem';

/** Keeps the InputSystem's keyboard bindings in step with the saved settings. */
export function useInputSettingsSync() {
  const bindings = useSettingsStore((s) => s.keyBindings);
  useEffect(() => {
    input.setBindings(bindings);
  }, [bindings]);
}

/** Keeps the AudioSystem's volume levels in step with the saved settings. */
export function useAudioSettingsSync() {
  const master = useSettingsStore((s) => s.masterVolume);
  const music = useSettingsStore((s) => s.musicVolume);
  const sfx = useSettingsStore((s) => s.sfxVolume);
  const muted = useSettingsStore((s) => s.muted);

  useEffect(() => {
    audio.setVolumes({ master, music, sfx, muted });
  }, [master, music, sfx, muted]);
}
