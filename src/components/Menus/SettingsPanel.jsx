import { useState } from 'react';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useProgressStore } from '../../store/useProgressStore';
import { useGameStore } from '../../store/useGameStore';
import { GRAPHICS_PRESETS } from '../../config/graphics';
import { toggleFullscreen, useFullscreen, isFullscreenSupported } from '../../utils/fullscreen';
import { Segmented, Slider, Toggle } from './FormControls';
import { ConfirmDialog } from './ConfirmDialog';
import { audio } from '../../systems/AudioSystem';

const multiplier = (v) => `${v.toFixed(2)}×`;

export function SettingsPanel() {
  const s = useSettingsStore();
  const set = s.setSetting;
  const resetProgress = useProgressStore((p) => p.resetProgress);
  const fullscreen = useFullscreen();
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const inGame = useGameStore((g) => g.screen === 'game');

  return (
    <div className="settings">
      <section className="settings__group">
        <h3 className="settings__heading">Graphics</h3>
        <Segmented
          label="Quality preset"
          value={s.quality}
          onChange={(v) => set('quality', v)}
          options={Object.entries(GRAPHICS_PRESETS).map(([value, p]) => ({
            value,
            label: p.label,
            hint: p.hint,
          }))}
        />
        {inGame && (
          <p className="field__desc">
            Resolution, bloom, lights and view distance change now. Anti-aliasing and shadows change from the next mission.
          </p>
        )}
        <Toggle
          label="Performance mode"
          description="Lower resolution, no bloom. Use if the game stutters."
          checked={s.performanceMode}
          onChange={(v) => set('performanceMode', v)}
        />
        {isFullscreenSupported() && (
          <Toggle label="Fullscreen" checked={fullscreen} onChange={() => toggleFullscreen()} />
        )}
        <Toggle
          label="Show FPS counter"
          description="Developer overlay"
          checked={s.showFps}
          onChange={(v) => set('showFps', v)}
        />
      </section>

      <section className="settings__group">
        <h3 className="settings__heading">Audio</h3>
        <Toggle label="Mute all" checked={s.muted} onChange={(v) => set('muted', v)} />
        <Slider label="Master volume" value={s.masterVolume} onChange={(v) => set('masterVolume', v)} />
        <Slider label="Music volume" value={s.musicVolume} onChange={(v) => set('musicVolume', v)} />
        <Slider
          label="Effects volume"
          value={s.sfxVolume}
          onChange={(v) => {
            set('sfxVolume', v);
            audio.ui('toggle');
          }}
        />
      </section>

      <section className="settings__group">
        <h3 className="settings__heading">Input</h3>
        <Slider
          label="Mouse sensitivity"
          value={s.mouseSensitivity}
          min={0.2}
          max={2}
          step={0.05}
          format={multiplier}
          onChange={(v) => set('mouseSensitivity', v)}
        />
        <Slider
          label="Camera sensitivity (touch)"
          value={s.cameraSensitivity}
          min={0.2}
          max={2}
          step={0.05}
          format={multiplier}
          onChange={(v) => set('cameraSensitivity', v)}
        />
        <Toggle label="Invert vertical look" checked={s.invertY} onChange={(v) => set('invertY', v)} />
        <p className="field__desc">Keyboard keys can be changed in Controls.</p>
      </section>

      <section className="settings__group">
        <h3 className="settings__heading">Interface</h3>
        <Toggle
          label="Show minimap"
          description="Radar in the top-right corner (hidden on small phone screens)"
          checked={s.showMinimap}
          onChange={(v) => set('showMinimap', v)}
        />
        <Toggle
          label="Camera shake"
          description="Screen shake from explosions and heavy hits. Turn off if it causes discomfort."
          checked={s.cameraShake}
          onChange={(v) => set('cameraShake', v)}
        />
      </section>

      <section className="settings__group settings__group--danger">
        <h3 className="settings__heading">Data</h3>
        <p className="field__desc">
          Progress and settings are stored only in this browser. Nothing is sent anywhere.
        </p>
        <div className="settings__row">
          <button className="btn btn--ghost" onClick={() => s.resetSettings()}>
            Restore default settings
          </button>
          <button className="btn btn--danger" onClick={() => setConfirmReset(true)}>
            Reset campaign progress
          </button>
        </div>
        {resetDone && (
          <p className="settings__notice" role="status">
            Campaign progress cleared.
          </p>
        )}
      </section>

      {confirmReset && (
        <ConfirmDialog
          title="Reset all progress?"
          body="Completed missions, unlocked missions and your best score will be erased from this browser. This cannot be undone."
          confirmLabel="Erase progress"
          onCancel={() => setConfirmReset(false)}
          onConfirm={() => {
            resetProgress();
            setConfirmReset(false);
            setResetDone(true);
          }}
        />
      )}
    </div>
  );
}
