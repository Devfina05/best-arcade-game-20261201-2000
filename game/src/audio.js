// All sound is synthesised with WebAudio: no audio files, no network. Short one-shot effects
// (shoot, explosion, pickup, hurt, power-up, wave horn, game over) plus a quiet bass-pulse
// sequencer that keeps time under the action. Nothing sounds until the first user gesture
// creates the audio context, so the title screen stays silent.

const MASTER_GAIN = 0.35;

function tone(context, destination, { type, from, to, seconds, gain, when = 0 }) {
  const oscillator = context.createOscillator();
  const envelope = context.createGain();
  const start = context.currentTime + when;
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(from, start);
  if (to !== undefined) oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + seconds);
  envelope.gain.setValueAtTime(0, start);
  envelope.gain.linearRampToValueAtTime(gain, start + 0.008);
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  oscillator.connect(envelope);
  envelope.connect(destination);
  oscillator.start(start);
  oscillator.stop(start + seconds + 0.05);
}

function noise(context, destination, { seconds, gain, frequency, when = 0 }) {
  const length = Math.max(1, Math.floor(context.sampleRate * seconds));
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < length; index += 1) data[index] = Math.random() * 2 - 1;
  const source = context.createBufferSource();
  source.buffer = buffer;
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = frequency;
  const envelope = context.createGain();
  const start = context.currentTime + when;
  envelope.gain.setValueAtTime(gain, start);
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  source.connect(filter);
  filter.connect(envelope);
  envelope.connect(destination);
  source.start(start);
  source.stop(start + seconds);
}

/** The bass line's 16-step pattern: root notes of a minor climb, one per eighth note. */
const BASS_STEPS = [55, 0, 55, 0, 65.41, 0, 55, 0, 49, 0, 49, 0, 58.27, 0, 73.42, 0];
const STEP_SECONDS = 60 / 132 / 2;

export function createAudio() {
  let context = null;
  let master = null;
  let muted = false;
  let musicTimer = 0;
  let stepIndex = 0;

  function ensure() {
    if (context !== null) return true;
    try {
      const AudioContext = window.AudioContext ?? window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = muted ? 0 : MASTER_GAIN;
      master.connect(context.destination);
      return true;
    } catch {
      return false;
    }
  }

  function ready() {
    return context !== null && context.state === 'running';
  }

  function play(fn) {
    if (!ensure() || !ready()) return;
    try {
      fn();
    } catch {
      // A sound that fails to schedule must never break the game loop.
    }
  }

  return {
    /** Call from any user gesture: creates and resumes the context. */
    unlock() {
      if (ensure() && context.state === 'suspended') context.resume().catch(() => {});
    },
    toggleMute() {
      muted = !muted;
      if (master !== null) master.gain.value = muted ? 0 : MASTER_GAIN;
      return muted;
    },
    isMuted() {
      return muted;
    },
    shoot() {
      play(() => tone(context, master, { type: 'square', from: 880, to: 240, seconds: 0.07, gain: 0.05 }));
    },
    enemyDie() {
      play(() => {
        noise(context, master, { seconds: 0.16, gain: 0.16, frequency: 1800 });
        tone(context, master, { type: 'sine', from: 320, to: 55, seconds: 0.2, gain: 0.14 });
      });
    },
    ember(combo) {
      play(() => tone(context, master, { type: 'sine', from: 1180 + Math.min(combo, 20) * 28, seconds: 0.09, gain: 0.07 }));
    },
    hurt() {
      play(() => {
        tone(context, master, { type: 'sawtooth', from: 170, to: 38, seconds: 0.32, gain: 0.2 });
        noise(context, master, { seconds: 0.2, gain: 0.12, frequency: 900 });
      });
    },
    dash() {
      play(() => noise(context, master, { seconds: 0.14, gain: 0.08, frequency: 3200 }));
    },
    powerup() {
      play(() => {
        [523.25, 659.25, 783.99].forEach((frequency, index) => {
          tone(context, master, { type: 'triangle', from: frequency, seconds: 0.14, gain: 0.1, when: index * 0.07 });
        });
      });
    },
    waveHorn() {
      play(() => {
        tone(context, master, { type: 'sawtooth', from: 220, seconds: 0.28, gain: 0.07 });
        tone(context, master, { type: 'sawtooth', from: 330, seconds: 0.34, gain: 0.07, when: 0.12 });
      });
    },
    gameOver() {
      play(() => {
        [392, 311.13, 233.08, 155.56].forEach((frequency, index) => {
          tone(context, master, { type: 'triangle', from: frequency, seconds: 0.34, gain: 0.12, when: index * 0.22 });
        });
      });
    },
    /** Advance the bass sequencer; call every frame with the frame's dt. */
    update(dt) {
      if (!ready()) return;
      musicTimer -= dt;
      while (musicTimer <= 0) {
        musicTimer += STEP_SECONDS;
        const frequency = BASS_STEPS[stepIndex % BASS_STEPS.length];
        stepIndex += 1;
        if (frequency > 0) {
          tone(context, master, { type: 'triangle', from: frequency, seconds: STEP_SECONDS * 0.9, gain: 0.055 });
        }
      }
    },
  };
}
