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

// Music: one shared groove; each arena sets its key, tempo, chords, lead voice
// and hook. The hook is a 2-bar phrase answered by a variation, over i-VI-III-VII
// style progressions, all in minor pentatonic so nothing clashes with effects.
// Steps are sixteenth notes; [step, scale degree, length in steps].
const HOOKS = {
  bounce: [
    [0, 4, 2],
    [3, 3, 1],
    [4, 2, 2],
    [6, 4, 2],
    [10, 5, 2],
    [12, 4, 3],
    [19, 2, 1],
    [20, 3, 2],
    [22, 2, 2],
    [24, 0, 4],
  ],
  march: [
    [0, 0, 2],
    [2, 2, 2],
    [4, 3, 1],
    [6, 2, 2],
    [8, 4, 4],
    [14, 3, 2],
    [16, 2, 2],
    [18, 3, 1],
    [20, 2, 2],
    [22, 1, 2],
    [24, 0, 6],
  ],
  call: [
    [0, 5, 1],
    [2, 4, 1],
    [4, 5, 2],
    [8, 7, 2],
    [11, 5, 1],
    [12, 4, 4],
    [20, 2, 1],
    [22, 3, 1],
    [24, 2, 2],
    [27, 0, 4],
  ],
  drift: [
    [0, 7, 4],
    [6, 5, 2],
    [8, 4, 4],
    [16, 5, 4],
    [22, 4, 2],
    [24, 2, 6],
  ],
};
const PENTATONIC = [0, 3, 5, 7, 10];
const SONGS = {
  menu: { root: 57, bpm: 104, chords: [0, 8, 3, 10], lead: 'felt', hook: 'bounce', drums: 0.16 },
  classic: { root: 57, bpm: 124, chords: [0, 8, 3, 10], lead: 'pluck', hook: 'bounce', drums: 1 },
  volcano: { root: 50, bpm: 116, chords: [0, 0, 8, 10], lead: 'growl', hook: 'march', drums: 1 },
  jungle: { root: 52, bpm: 120, chords: [0, 10, 8, 10], lead: 'marimba', hook: 'call', drums: 1 },
  ice: { root: 54, bpm: 104, chords: [0, 8, 5, 3], lead: 'bell', hook: 'drift', drums: 0.6 },
  lab: { root: 48, bpm: 132, chords: [0, 8, 5, 7], lead: 'square', hook: 'bounce', drums: 1 },
  desert: { root: 50, bpm: 110, chords: [0, 1, 0, 10], lead: 'reed', hook: 'call', drums: 0.8 },
};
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
      step = (step + 1) % 64;
    }
  }
  function playStep(s, at) {
    const tune = SONGS[song],
      bar = s >> 4,
      beat = s & 15,
      len = sixteenth(),
      chord = tune.root + tune.chords[bar],
      drums = tune.drums,
      heat = hazard ? 1 : 0;
    const bus = musicBus;
    if (drums) {
      if ([0, 7, 8].includes(beat) || (heat && [4, 12].includes(beat)) || (s === 62 && heat))
        tone({ at, freq: 150, to: 42, glide: 0.11, peak: 0.3 * drums, decay: 0.24, bus });
      if (beat === 4 || beat === 12) {
        hiss({ at, type: 'highpass', freq: 1600, peak: 0.1 * drums, decay: 0.12, bus });
        tone({ at, wave: 'triangle', freq: 190, to: 140, peak: 0.12 * drums, decay: 0.08, bus });
      }
      if (beat % 2 === 0 || heat)
        hiss({
          at,
          type: 'highpass',
          freq: 7500,
          peak: (beat % 4 === 2 ? 0.07 : 0.035) * drums,
          decay: 0.03,
          bus,
          pan: beat % 4 === 2 ? 0.25 : -0.15,
        });
    }
    // Bass: a bouncy root-octave figure; denser while the hazard runs.
    if ([0, 3, 6, 8, 11, 14].includes(beat) || (heat && beat % 2 === 0)) {
      const up = beat === 6 || beat === 14 ? 12 : 0;
      tone({
        at,
        wave: 'triangle',
        freq: NOTE(chord - 24 + up),
        peak: drums ? 0.2 : 0.16,
        decay: len * (drums ? 1.6 : 3),
        bus,
      });
      if (drums)
        tone({
          at,
          wave: 'square',
          freq: NOTE(chord - 24 + up),
          peak: 0.05,
          decay: len * 1.2,
          filter: { freq: 900, to: 200 },
          bus,
        });
    }
    // Menu and calm arenas get a soft chord pad at each bar.
    if (beat === 0 && drums < 1)
      for (const [i, interval] of [0, 3, 7, 10].entries())
        tone({
          at,
          wave: 'sawtooth',
          freq: NOTE(chord - 12 + interval),
          detune: i % 2 ? 7 : -7,
          peak: 0.05,
          attack: 0.5,
          decay: len * 15,
          filter: { freq: 900 },
          bus,
        });
    // Hook on bars 1-2, answered an octave lower with a sparser phrase on bars 3-4.
    const phrase = HOOKS[tune.hook],
      local = s & 31;
    for (const [at16, degree, length] of phrase) {
      if (at16 !== local || (bar >= 2 && degree > 4 && !heat)) continue;
      const octave = bar >= 2 ? 0 : 12;
      const pitch = tune.root + PENTATONIC[degree % 5] + 12 * Math.floor(degree / 5) + octave;
      lead(tune.lead, NOTE(pitch), at, len * length);
    }
    // A quiet off-beat arpeggio keeps motion between hook notes.
    if (beat % 4 === 2 && drums) {
      const arp = [0, 7, 12, 7][(s >> 2) & 3];
      tone({
        at,
        wave: 'triangle',
        freq: NOTE(chord + arp),
        peak: 0.035,
        decay: len * 1.5,
        bus: echo,
      });
    }
  }
  function lead(voice, freq, at, length) {
    const bus = musicBus,
      decay = Math.max(0.12, length);
    const send = () => tone({ at, wave: 'triangle', freq, peak: 0.03, decay, bus: echo });
    if (voice === 'felt') {
      tone({
        at,
        freq,
        wave: 'triangle',
        peak: 0.075,
        attack: 0.015,
        decay: length * 1.25,
        filter: { freq: 1850, to: 650 },
        bus,
      });
      tone({ at, freq: freq * 2, peak: 0.016, attack: 0.012, decay: 0.12, bus });
    } else if (voice === 'pluck') {
      tone({ at, wave: 'square', freq, peak: 0.09, decay, filter: { freq: 3200, to: 500 }, bus });
      send();
    } else if (voice === 'square') {
      tone({ at, wave: 'square', freq, peak: 0.07, decay, filter: { freq: 1800, q: 4 }, bus });
      tone({ at, wave: 'square', freq: freq * 2, peak: 0.02, decay: 0.08, bus });
      send();
    } else if (voice === 'growl') {
      tone({ at, wave: 'sawtooth', freq, peak: 0.08, decay, filter: { freq: 1400, to: 300 }, bus });
      tone({
        at,
        wave: 'sawtooth',
        freq,
        detune: 12,
        peak: 0.05,
        decay,
        filter: { freq: 900 },
        bus,
      });
    } else if (voice === 'marimba') {
      tone({ at, freq, peak: 0.16, decay: 0.3, bus });
      tone({ at, freq: freq * 4, peak: 0.04, decay: 0.05, bus });
      send();
    } else if (voice === 'reed') {
      tone({
        at,
        wave: 'sawtooth',
        freq,
        peak: 0.06,
        attack: 0.04,
        decay,
        filter: { freq: 1100, q: 6 },
        bus,
      });
      send();
    } else {
      tone({ at, freq, peak: 0.1, decay: decay + 0.4, bus });
      tone({ at, freq: freq * 2.76, peak: 0.025, decay: 0.25, bus });
      send();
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
    explosion(size = 1, pan = 0) {
      if (!ready() || !throttle('boom', 0.07)) return;
      const weight = Math.min(1.4, 0.7 + size * 0.12);
      const at = context.currentTime;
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
      hiss({ type: 'highpass', freq: 2500, peak: 0.12, decay: 0.07, pan });
    },
    place(pan = 0) {
      if (!ready()) return;
      tone({ freq: vary(320), to: 180, glide: 0.06, peak: 0.4, decay: 0.09, pan });
      hiss({ type: 'highpass', freq: 5000, peak: 0.05, attack: 0.02, decay: 0.25, pan });
    },
    crate(pan = 0) {
      if (!ready() || !throttle('crate', 0.05)) return;
      hiss({ freq: vary(1300, 0.2), q: 2.5, peak: 0.6, decay: 0.12, pan });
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
