// Blastirmish sound: every effect and every music loop is synthesised with the
// Web Audio API, so the game ships no audio files.
//
// Graph: voices -> sfx / music bus -> compressor -> speakers. The music bus has
// a low-pass "duck" filter used while paused, and a tempo-synced echo send.
// The context starts on the first user gesture (browser autoplay rules) and is
// suspended while the page is hidden.

const NOTE = n => 440 * 2 ** ((n - 69) / 12); // MIDI note -> Hz
const loudness = percent => (percent / 100) ** 2; // a slider that feels linear
// The synthesised parts are written with headroom; this lifts the music bus to
// sit under the effects at matching slider positions.
const MUSIC_GAIN = 2.6;

import { SONGS } from './score.mjs';
// Hazard ambience per arena: filtered noise with a slow swell, plus an optional drone.
const AMBIENCE = {
  classic: { type: 'lowpass', freq: 160, q: 0.7, lfo: 0.25, level: 0.5 },
  volcano: { type: 'lowpass', freq: 120, q: 1.2, lfo: 0.4, level: 0.7, drone: 36 },
  jungle: { type: 'bandpass', freq: 700, q: 3, lfo: 5.5, level: 0.22 },
  ice: { type: 'bandpass', freq: 450, q: 0.8, lfo: 0.18, level: 0.5 },
  lab: { type: 'lowpass', freq: 300, q: 4, lfo: 0.7, level: 0.25, drone: 31 },
  desert: { type: 'bandpass', freq: 1500, q: 0.6, lfo: 0.3, level: 0.3 },
};
// Hazard-start stingers: a rising call over a low boom, coloured per arena.
const STINGERS = {
  classic: { wave: 'square', notes: [57, 64, 69], gap: 0.12 },
  volcano: { wave: 'sawtooth', notes: [38, 41, 45], gap: 0.16 },
  jungle: { wave: 'triangle', notes: [64, 67, 71, 76], gap: 0.09 },
  ice: { wave: 'sine', notes: [78, 83, 85, 90], gap: 0.08 },
  lab: { wave: 'square', notes: [76, 69, 76, 69], gap: 0.14 },
  desert: { wave: 'sawtooth', notes: [50, 51, 55, 50], gap: 0.15 },
};

export function createAudio() {
  let context = null,
    compressor,
    sfxBus,
    musicBus,
    musicLevel,
    duckFilter,
    echo,
    noise;
  let soundVolume = 0.64,
    musicVolume = 0.25,
    ducked = false;
  const musicGain = () => musicVolume * MUSIC_GAIN * (ducked ? 0.4 : 1);
  // Music state survives until the context exists, then starts playing.
  let song = null,
    hazard = false,
    step = 0,
    nextStep = 0,
    scheduler = 0,
    ambience = null;
  const lastPlayed = new Map();

  function unlock() {
    if (!context) {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      context = new Context({ latencyHint: 'interactive' });
      compressor = context.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.2;
      compressor.connect(context.destination);
      sfxBus = context.createGain();
      sfxBus.gain.value = soundVolume;
      sfxBus.connect(compressor);
      musicLevel = context.createGain();
      musicLevel.gain.value = musicGain();
      duckFilter = context.createBiquadFilter();
      duckFilter.frequency.value = 18000;
      musicBus = context.createGain();
      musicBus.connect(duckFilter).connect(musicLevel).connect(compressor);
      echo = context.createDelay(1);
      const feedback = context.createGain(),
        damping = context.createBiquadFilter();
      feedback.gain.value = 0.28;
      damping.frequency.value = 2400;
      echo.connect(damping).connect(feedback).connect(echo);
      damping.connect(musicBus);
      noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      if (song) startSong();
    }
    if (context.state === 'suspended' && !document.hidden) context.resume();
  }
  for (const type of ['pointerdown', 'keydown'])
    window.addEventListener(type, unlock, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!context) return;
    if (document.hidden) context.suspend();
    else context.resume();
  });

  const ready = () => context && context.state === 'running';
  // Repeated effects (a chain of explosions) are thinned to one per gap.
  function throttle(name, gap) {
    const now = context.currentTime;
    if (now - (lastPlayed.get(name) ?? -1) < gap) return false;
    lastPlayed.set(name, now);
    return true;
  }

  // One voice: source -> optional filter -> envelope -> optional pan -> bus.
  function envelope(at, peak, attack, decay, bus, pan = 0) {
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(peak, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
    if (pan) {
      const panner = context.createStereoPanner();
      panner.pan.value = pan;
      gain.connect(panner).connect(bus);
    } else gain.connect(bus);
    return gain;
  }
  function tone({
    at = context.currentTime,
    wave = 'sine',
    freq,
    to,
    glide = 0.1,
    peak = 0.3,
    attack = 0.005,
    decay = 0.2,
    bus = sfxBus,
    pan = 0,
    filter,
    detune = 0,
  }) {
    const osc = context.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, at);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, at + glide);
    osc.detune.value = detune;
    const out = envelope(at, peak, attack, decay, bus, pan);
    if (filter) {
      const f = context.createBiquadFilter();
      f.type = filter.type ?? 'lowpass';
      f.frequency.setValueAtTime(filter.freq, at);
      if (filter.to) f.frequency.exponentialRampToValueAtTime(filter.to, at + attack + decay);
      f.Q.value = filter.q ?? 0.7;
      osc.connect(f).connect(out);
    } else osc.connect(out);
    osc.start(at);
    osc.stop(at + attack + decay + 0.05);
  }
  function hiss({
    at = context.currentTime,
    type = 'bandpass',
    freq,
    to,
    q = 1,
    peak = 0.3,
    attack = 0.003,
    decay = 0.15,
    bus = sfxBus,
    pan = 0,
  }) {
    const source = context.createBufferSource();
    source.buffer = noise;
    source.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = context.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, at);
    if (to) f.frequency.exponentialRampToValueAtTime(to, at + attack + decay);
    f.Q.value = q;
    source.connect(f).connect(envelope(at, peak, attack, decay, bus, pan));
    source.start(at, Math.random() * 1.5);
    source.stop(at + attack + decay + 0.05);
  }
  const vary = (value, spread = 0.08) => value * (1 + (Math.random() * 2 - 1) * spread);

  // ---- Music ----
  const sixteenth = () => 60 / (SONGS[song].bpm * (hazard ? 1.13 : 1)) / 4;
  function startSong() {
    if (!context || !song) return;
    step = 0;
    nextStep = context.currentTime + 0.08;
    echo.delayTime.value = sixteenth() * 3;
    clearInterval(scheduler);
    scheduler = setInterval(schedule, 25);
  }
  function schedule() {
    if (!ready() || !song) return;
    // After a long suspend the clock jumps; restart the bar instead of catching up.
    if (nextStep < context.currentTime - 0.2) nextStep = context.currentTime + 0.05;
    while (nextStep < context.currentTime + 0.12) {
      playStep(step, nextStep);
      nextStep += sixteenth();
      step = (step + 1) % 128;
    }
  }
  function playStep(s, at) {
    const t = SONGS[song],
      bar = s >> 4,
      beat = s & 15,
      len = sixteenth();
    const [offset, third] = t.chords[bar],
      chord = t.root + offset,
      bus = musicBus;
    const kick = t.kick.includes(beat) || (hazard && beat === 12);
    const fill = bar % 4 === 3 && beat >= 14;
    if (kick) {
      tone({ at, freq: 145, to: 52, glide: 0.085, peak: 0.32 * t.level, decay: 0.18, bus });
      tone({ at, freq: 380, to: 105, glide: 0.035, peak: 0.08 * t.level, decay: 0.048, bus });
    }
    if (t.snare.includes(beat) || (fill && hazard)) {
      const hand = t.kit === 'skin' || t.kit === 'frame';
      const head = hand ? (beat % 2 ? 310 : 185) : t.kit === 'glass' ? 1450 : 202;
      tone({
        at,
        wave: 'triangle',
        freq: head,
        to: head * 0.68,
        glide: 0.052,
        peak: (hand ? 0.19 : 0.105) * t.level,
        decay: hand ? 0.16 : 0.08,
        bus,
      });
      hiss({
        at: at + 0.007,
        freq: hand ? 980 : t.kit === 'glass' ? 4500 : 2100,
        to: hand ? 450 : 1200,
        q: 0.85,
        peak: (hand ? 0.1 : 0.21) * t.level,
        decay: t.kit === 'kit' ? 0.16 : 0.085,
        bus,
        pan: 0.12,
      });
    }
    if (beat % 4 === 2 || (hazard && beat % 2 === 0)) {
      hiss({
        at,
        freq: t.kit === 'frame' ? 3700 : 6200,
        q: 0.85,
        peak: 0.09 * t.level,
        decay: fill ? 0.13 : 0.047,
        bus,
        pan: -0.2,
      });
    }
    if (t.bass.includes(beat) || (hazard && fill)) {
      let note = chord;
      while (note > 43) note -= 12;
      if (beat >= 12) note += bar % 2 ? 7 : 12;
      else if (!kick && bar % 2)
        note += t.kit === 'kit' ? 7 : t.kit === 'frame' ? 1 : t.kit === 'circuit' ? 12 : 0;
      const f = NOTE(note),
        attack = kick ? 0.028 : 0.009,
        decay = len * (beat === 0 ? 2.9 : 1.85);
      // Fundamental for headphones; second and third partials carry the line on a phone.
      tone({ at, freq: f, peak: 0.255, attack, decay, bus });
      tone({ at, freq: f * 2, wave: 'triangle', peak: 0.135, attack, decay: decay * 0.88, bus });
      tone({ at, freq: f * 3, peak: 0.051, attack, decay: decay * 0.75, bus });
    }
    if (t.comp.includes(beat)) {
      const i = t.comp.indexOf(beat);
      if (t.kit === 'kit') {
        for (const interval of [0, 7])
          instrument('guitar', NOTE(chord - 12 + interval), at, len, 0.42, -0.22);
      } else if (
        t.kit === 'skin' ||
        t.kit === 'frame' ||
        t.kit === 'circuit' ||
        t.kit === 'glass'
      ) {
        instrument(
          t.kit === 'skin'
            ? 'wood'
            : t.kit === 'frame'
              ? 'lute'
              : t.kit === 'glass'
                ? 'piano'
                : 'orbit',
          NOTE(chord + [0, 7, third + 12, 7][i % 4]),
          at,
          len * 2,
          0.46,
          -0.24,
        );
      } else
        for (const n of [third, 7]) instrument('keys', NOTE(chord + n), at, len * 2, 0.48, -0.22);
    }
    const response = bar % 2 === 1;
    for (const [when, degree, duration] of bar === 4 || bar === 6
      ? t.bridge
      : response
        ? t.replies
        : t.calls) {
      if (when !== beat || (bar === 7 && beat > 12)) continue;
      const d = (degree + (bar === 5 ? 2 : 0)) % t.scale.length;
      instrument(
        response && bar >= 3 ? t.partner : t.voice,
        NOTE(t.root + t.scale[d] + (song === 'volcano' ? 0 : 12)),
        at,
        len * duration,
        0.93,
        response ? 0.14 : 0.05,
      );
    }
    if (hazard && (beat === 3 || beat === 11))
      instrument('wood', NOTE(chord + 19), at, len, 0.44, -0.32);
  }
  function instrument(voice, freq, at, length, gain, pan) {
    const bus = musicBus;
    const part = (ratio, amp, decay, wave = 'sine', attack = 0.005, extra = {}) =>
      tone({ at, bus, pan, freq: freq * ratio, peak: amp * gain, decay, wave, attack, ...extra });
    if (voice === 'piano' || voice === 'keys') {
      part(1, 0.15, length * (voice === 'piano' ? 1.65 : 1.25), 'triangle', 0.008);
      part(2.002, 0.049, length * 0.82);
      part(3.015, 0.027, 0.085);
    } else if (voice === 'guitar') {
      part(1, 0.105, length * 1.18, 'sawtooth', 0.004, { filter: { freq: 2300, to: 440 } });
      part(1.006, 0.047, length * 0.82, 'square', 0.005, { filter: { freq: 1420, to: 380 } });
    } else if (voice === 'flute') {
      part(1, 0.17, length, 'sine', 0.042);
      part(2, 0.045, length * 0.85, 'sine', 0.032);
      hiss({ at, freq: 1900, q: 1.5, peak: 0.035 * gain, decay: 0.085, bus, pan });
    } else if (voice === 'lute' || voice === 'pluck') {
      part(1, 0.12, length * 1.15, 'triangle');
      part(2.006, 0.062, 0.1, voice === 'lute' ? 'sawtooth' : 'square', 0.003, {
        filter: { freq: 2600, to: 680 },
      });
      part(3, 0.025, 0.12);
    } else if (voice === 'wood') {
      part(1, 0.155, 0.21);
      part(3.96, 0.05, 0.065);
    } else {
      part(1, 0.124, length, 'sine', 0.022);
      part(2.51, 0.045, 0.14);
      part(2.002, 0.043, length * 0.9);
      tone({ at, bus: echo, pan: -pan, freq, peak: 0.025 * gain, attack: 0.02, decay: length });
    }
  }

  function startAmbience(arena) {
    stopAmbience();
    const spec = AMBIENCE[arena];
    if (!spec || !context) return;
    const at = context.currentTime,
      level = context.createGain(),
      swell = context.createGain(),
      lfo = context.createOscillator(),
      depth = context.createGain(),
      filter = context.createBiquadFilter(),
      source = context.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    filter.type = spec.type;
    filter.frequency.value = spec.freq;
    filter.Q.value = spec.q;
    lfo.frequency.value = spec.lfo;
    depth.gain.value = 0.4;
    swell.gain.value = 0.6;
    lfo.connect(depth).connect(swell.gain);
    level.gain.setValueAtTime(0, at);
    level.gain.linearRampToValueAtTime(spec.level * 0.5, at + 2.5);
    source.connect(filter).connect(swell).connect(level).connect(sfxBus);
    const nodes = [source, lfo];
    if (spec.drone) {
      for (const detune of [-8, 8]) {
        const osc = context.createOscillator();
        osc.frequency.value = NOTE(spec.drone);
        osc.detune.value = detune;
        osc.connect(swell);
        nodes.push(osc);
      }
    }
    nodes.forEach(n => n.start());
    ambience = { level, nodes };
  }
  function stopAmbience() {
    if (!ambience || !context) return (ambience = null);
    const { level, nodes } = ambience,
      at = context.currentTime;
    level.gain.cancelScheduledValues(at);
    level.gain.setTargetAtTime(0, at, 0.25);
    nodes.forEach(n => n.stop(at + 1.5));
    ambience = null;
  }

  const api = {
    unlock,
    setVolumes(sound, music) {
      soundVolume = loudness(sound);
      musicVolume = loudness(music);
      if (!context) return;
      sfxBus.gain.setTargetAtTime(soundVolume, context.currentTime, 0.03);
      musicLevel.gain.setTargetAtTime(musicGain(), context.currentTime, 0.03);
    },
    // 'menu', an arena id, or null for silence. Restarting the same song is a no-op.
    music(next) {
      if (next === song) return;
      song = next && SONGS[next] ? next : null;
      hazard = false;
      if (!context) return;
      clearInterval(scheduler);
      stopAmbience();
      // Fade the old loop's tail, then restore the bus for the new song.
      const at = context.currentTime;
      musicBus.gain.cancelScheduledValues(at);
      musicBus.gain.setTargetAtTime(0, at, 0.08);
      if (song) {
        musicBus.gain.setTargetAtTime(1, at + 0.35, 0.05);
        setTimeout(startSong, 350);
      }
    },
    // Paused: the music sinks, quieter and muffled, instead of stopping.
    duck(on) {
      ducked = on;
      if (!context) return;
      duckFilter.frequency.setTargetAtTime(on ? 500 : 18000, context.currentTime, 0.1);
      musicLevel.gain.setTargetAtTime(musicGain(), context.currentTime, 0.1);
    },
    hazard(arena) {
      hazard = true;
      if (!ready()) return;
      echo.delayTime.setTargetAtTime(sixteenth() * 3, context.currentTime, 0.06);
      const spec = STINGERS[arena] ?? STINGERS.classic,
        at = context.currentTime;
      tone({ at, freq: 90, to: 30, glide: 0.8, peak: 0.6, decay: 1.2 });
      hiss({ at, type: 'lowpass', freq: 600, to: 80, peak: 0.35, decay: 1.4 });
      spec.notes.forEach((n, i) =>
        tone({
          at: at + 0.1 + i * spec.gap,
          wave: spec.wave,
          freq: NOTE(n),
          peak: 0.12,
          decay: 0.35,
          filter: { freq: 2600 },
        }),
      );
      startAmbience(arena);
    },
    explosion(size = 1, pan = 0, arena = 'classic') {
      if (!ready() || !throttle('boom', 0.07)) return;
      const weight = Math.min(1.4, 0.7 + size * 0.12);
      const at = context.currentTime;
      // Different materials ring at different pitches; retain the shared, low impact cue.
      const [body, overtone, tail] = {
        classic: [138, 216, 0.13],
        volcano: [92, 158, 0.23],
        jungle: [154, 262, 0.15],
        ice: [210, 1230, 0.19],
        lab: [128, 690, 0.12],
        desert: [112, 355, 0.18],
      }[arena] ?? [138, 216, 0.13];
      tone({
        at,
        freq: body,
        to: body * 0.52,
        glide: 0.085,
        wave: 'triangle',
        peak: 0.2 * weight,
        decay: tail,
        pan,
      });
      tone({
        at: at + 0.028,
        freq: overtone,
        to: overtone * (arena === 'lab' ? 0.38 : 0.88),
        glide: tail,
        peak: 0.11 * weight,
        decay: tail,
        pan,
      });
      // A sharp pressure front, a midrange punch audible on phone speakers,
      // then a darker reflection. Keep the tail below the next placement cue.
      hiss({
        at,
        type: 'highpass',
        freq: 1300,
        peak: 0.58 * weight,
        attack: 0.001,
        decay: 0.045,
        pan,
      });
      hiss({
        at: at + 0.014,
        freq: vary(340),
        to: 95,
        q: 0.85,
        peak: 0.9 * weight,
        decay: 0.38,
        pan,
      });
      hiss({
        at: at + 0.09,
        type: 'lowpass',
        freq: 1350,
        to: 130,
        peak: 0.24 * weight,
        decay: 0.46,
        pan: -pan * 0.35,
      });
      tone({
        freq: vary(110),
        to: 38,
        glide: 0.25,
        peak: 0.7 * weight,
        decay: 0.45,
        pan: pan * 0.5,
      });
      hiss({
        type: 'lowpass',
        freq: vary(3200),
        to: 160,
        q: 0.8,
        peak: 0.55 * weight,
        decay: 0.5,
        pan,
      });
      // A short pitched body reads as impact even below a phone speaker's bass cutoff.
      tone({
        at: at + 0.012,
        wave: 'triangle',
        freq: vary(215),
        to: 90,
        glide: 0.095,
        peak: 0.27 * weight,
        decay: 0.19,
        pan,
      });
      const color =
        { ice: 2700, lab: 1800, jungle: 650, desert: 520, volcano: 760, classic: 1050 }[song] ||
        1050;
      hiss({
        at: at + 0.055,
        freq: color,
        to: color * 0.42,
        q: 1.6,
        peak: 0.3 * weight,
        decay: 0.19,
        pan,
      });
    },
    place(pan = 0) {
      if (!ready()) return;
      tone({
        wave: 'triangle',
        freq: vary(285),
        to: 115,
        glide: 0.045,
        peak: 0.34,
        decay: 0.095,
        pan,
      });
      tone({
        at: context.currentTime + 0.018,
        freq: song === 'lab' ? 1160 : 640,
        to: song === 'lab' ? 860 : 380,
        glide: 0.034,
        peak: 0.12,
        decay: 0.065,
        pan,
      });
      hiss({ type: 'highpass', freq: 5000, peak: 0.05, attack: 0.02, decay: 0.25, pan });
    },
    crate(pan = 0) {
      if (!ready() || !throttle('crate', 0.05)) return;
      const grain =
        { ice: 2900, lab: 1850, desert: 1280, volcano: 780, jungle: 640, classic: 950 }[song] ||
        950;
      for (const [i, delay] of [0, 0.032, 0.08].entries())
        hiss({
          at: context.currentTime + delay,
          freq: vary(grain * (1 + i * 0.31)),
          to: grain * 0.62,
          q: 1.8,
          peak: 0.52 / (1 + i * 0.55),
          decay: 0.105 - i * 0.016,
          pan,
        });
      tone({
        wave: 'triangle',
        freq: vary(240),
        to: 120,
        glide: 0.08,
        peak: 0.12,
        decay: 0.1,
        pan,
      });
    },
    thud(pan = 0) {
      if (!ready() || !throttle('thud', 0.06)) return;
      tone({ freq: 70, to: 32, glide: 0.2, peak: 0.45, decay: 0.3, pan });
      hiss({ type: 'lowpass', freq: 900, to: 120, peak: 0.25, decay: 0.3, pan });
    },
    mechanism(kind, pan = 0) {
      if (!ready() || !throttle(kind, 0.18)) return;
      const at = context.currentTime;
      if (kind === 'portal') {
        tone({ wave: 'triangle', freq: 280, to: 820, glide: 0.13, peak: 0.16, decay: 0.18, pan });
      } else if (kind === 'freeze' || kind === 'thaw' || kind === 'ice') {
        const breaking = kind !== 'freeze';
        for (const [i, n] of [0, 7, 12].entries())
          tone({
            at: at + i * 0.018,
            freq: NOTE((breaking ? 82 : 74) + n),
            peak: 0.11 / (1 + i),
            decay: breaking ? 0.09 : 0.24,
            pan,
          });
        if (breaking) hiss({ type: 'highpass', freq: 2300, peak: 0.22, decay: 0.09, pan });
      } else {
        const [freq, to, duration] = {
          volcano: [420, 75, 0.39],
          lab: [780, 70, 0.32],
          jungle: [1150, 350, 0.22],
          desert: [320, 95, 0.48],
          snow: [1100, 280, 0.38],
          gate: [760, 280, 0.14],
          spike: [2100, 670, 0.1],
        }[kind];
        hiss({ at, freq, to, q: kind === 'lab' ? 2 : 0.85, peak: 0.32, decay: duration, pan });
      }
    },
    powerup() {
      if (!ready()) return;
      const at = context.currentTime;
      [72, 76, 79, 84].forEach((n, i) =>
        tone({
          at: at + i * 0.05,
          wave: 'square',
          freq: NOTE(n),
          peak: 0.17,
          decay: 0.12,
          filter: { freq: 4000 },
        }),
      );
    },
    // You falling is a long slide down; anyone else is a short pop.
    eliminated(you, fell, pan = 0) {
      if (!ready()) return;
      if (fell)
        hiss({ type: 'lowpass', freq: 1800, to: 200, peak: 0.3, attack: 0.05, decay: 0.6, pan });
      if (you)
        tone({
          wave: 'triangle',
          freq: 660,
          to: 110,
          glide: 0.7,
          peak: 0.25,
          decay: 0.8,
          filter: { freq: 2200 },
        });
      else {
        tone({ wave: 'sine', freq: 900, to: 250, glide: 0.2, peak: 0.26, decay: 0.25, pan });
        hiss({ freq: 2000, q: 3, peak: 0.12, decay: 0.06, pan });
      }
    },
    countdown(count) {
      if (!ready()) return;
      if (count > 0)
        tone({ wave: 'triangle', freq: NOTE(76), peak: 0.22, decay: 0.18, filter: { freq: 3000 } });
      else {
        const at = context.currentTime;
        tone({
          at,
          wave: 'square',
          freq: NOTE(88),
          peak: 0.12,
          decay: 0.4,
          filter: { freq: 3500 },
        });
        tone({ at, wave: 'triangle', freq: NOTE(76), peak: 0.2, decay: 0.45 });
        hiss({ at, type: 'highpass', freq: 6000, peak: 0.08, decay: 0.25 });
      }
    },
    // Round and match results: a short jingle over a silenced loop.
    result(outcome, match = false) {
      api.music(null);
      if (!ready()) return;
      const at = context.currentTime + 0.15;
      const melody = {
        win: match ? [67, 71, 74, 79, 83, 86] : [67, 71, 74, 79],
        lose: [67, 63, 60, 55],
        draw: [67, 65, 67],
      }[outcome];
      melody.forEach((n, i) => {
        const last = i === melody.length - 1;
        tone({
          at: at + i * 0.13,
          wave: outcome === 'win' ? 'square' : 'triangle',
          freq: NOTE(n),
          peak: outcome === 'win' ? 0.2 : 0.24,
          decay: last ? 0.8 : 0.16,
          filter: { freq: 3000 },
        });
        if (last && outcome === 'win')
          tone({ at: at + i * 0.13, freq: NOTE(n - 12), peak: 0.15, decay: 0.9 });
      });
    },
    ui(kind = 'click') {
      if (!ready() || !throttle('ui', 0.03)) return;
      const notes = { click: [74, 0.12], confirm: [79, 0.14], back: [67, 0.1] }[kind];
      tone({
        wave: 'triangle',
        freq: NOTE(notes[0]),
        to: NOTE(notes[0] + 5),
        glide: 0.04,
        peak: notes[1],
        decay: 0.07,
      });
      if (kind === 'confirm')
        tone({
          at: context.currentTime + 0.05,
          wave: 'triangle',
          freq: NOTE(86),
          peak: 0.08,
          decay: 0.12,
        });
    },
  };
  return api;
}
