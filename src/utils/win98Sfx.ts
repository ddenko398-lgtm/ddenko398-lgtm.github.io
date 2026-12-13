const SFX_ENABLED_KEY = 'bald_cat_sfx_enabled_v1';

export type Win98SfxName = 'click' | 'popup' | 'complete' | 'error';

const SFX_URLS: Record<Win98SfxName, string> = {
  click: '/sfx/start.wav',
  popup: '/sfx/ding.wav',
  complete: '/sfx/tada.wav',
  error: '/sfx/chord.wav',
};

const SFX_VOLUMES: Record<Win98SfxName, number> = {
  click: 0.7,
  popup: 0.55,
  complete: 0.6,
  error: 0.5,
};

let audioCtx: AudioContext | null = null;
const bufferCache: Partial<Record<Win98SfxName, AudioBuffer>> = {};
const bufferPromises: Partial<Record<Win98SfxName, Promise<AudioBuffer | null>>> = {};

export function isSfxEnabled(): boolean {
  try {
    const raw = localStorage.getItem(SFX_ENABLED_KEY);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

export function setSfxEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SFX_ENABLED_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  return audioCtx;
}

async function loadSfxBuffer(name: Win98SfxName): Promise<AudioBuffer | null> {
  const cached = bufferCache[name];
  if (cached) return cached;

  const existingPromise = bufferPromises[name];
  if (existingPromise) return existingPromise;

  const ctx = getAudioContext();
  if (!ctx) return null;

  const promise = (async () => {
    try {
      const res = await fetch(SFX_URLS[name]);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arr);
      bufferCache[name] = decoded;
      return decoded;
    } catch {
      return null;
    }
  })();

  bufferPromises[name] = promise;
  return promise;
}

export function preloadWin98Sfx(): void {
  (['click', 'popup', 'complete', 'error'] as Win98SfxName[]).forEach((name) => {
    void loadSfxBuffer(name);
  });
}

function playFallbackAudio(name: Win98SfxName): void {
  try {
    const audio = new Audio(SFX_URLS[name]);
    audio.volume = SFX_VOLUMES[name];
    void audio.play().catch(() => {
      // Ignore autoplay blocks
    });
  } catch {
    // Ignore audio unsupported errors
  }
}

export function playWin98Sfx(name: Win98SfxName, force = false): void {
  if (!force && !isSfxEnabled()) return;
  if (typeof window === 'undefined') return;

  const ctx = getAudioContext();
  if (!ctx) {
    playFallbackAudio(name);
    return;
  }

  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }

  const cached = bufferCache[name];
  if (cached) {
    try {
      const src = ctx.createBufferSource();
      src.buffer = cached;
      const gain = ctx.createGain();
      gain.gain.value = SFX_VOLUMES[name];
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start(0);
      return;
    } catch {
      playFallbackAudio(name);
      return;
    }
  }

  void loadSfxBuffer(name).then((decoded) => {
    if (!decoded) {
      playFallbackAudio(name);
      return;
    }
    try {
      const src = ctx.createBufferSource();
      src.buffer = decoded;
      const gain = ctx.createGain();
      gain.gain.value = SFX_VOLUMES[name];
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start(0);
    } catch {
      playFallbackAudio(name);
    }
  });
}
