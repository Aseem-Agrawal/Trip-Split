"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Volume2, VolumeX } from "lucide-react";
import {
  isRetroSfxEnabled,
  initializeRetroSfxPreference,
  playSplitFlapCascade,
  prepareRetroSfx,
  setRetroSfxEnabled,
  subscribeRetroSfx,
} from "@/lib/retroSfx";

export default function SfxToggle() {
  const enabled = useSyncExternalStore(subscribeRetroSfx, isRetroSfxEnabled, () => true);
  const [preferenceError, setPreferenceError] = useState(false);

  useEffect(() => {
    initializeRetroSfxPreference();
  }, []);

  function toggle() {
    const nextEnabled = !enabled;
    setPreferenceError(!setRetroSfxEnabled(nextEnabled));
    if (nextEnabled) {
      prepareRetroSfx();
      playSplitFlapCascade(3);
    }
  }

  return (
    <div className="sfx-control">
      <button
        aria-label={`Sound effects ${enabled ? "on" : "off"}`}
        aria-pressed={enabled}
        className={`sfx-toggle ${enabled ? "is-on" : "is-off"}`}
        onClick={toggle}
        title={enabled ? "Turn sound effects off" : "Turn sound effects on"}
        type="button"
      >
        {enabled ? <Volume2 aria-hidden="true" size={14} /> : <VolumeX aria-hidden="true" size={14} />}
        <span>SFX {enabled ? "ON" : "OFF"}</span>
      </button>
      {preferenceError && <span aria-live="polite" className="sfx-preference-error">Preference not saved</span>}
    </div>
  );
}
