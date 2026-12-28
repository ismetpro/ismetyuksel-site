/** Dosyasız sesler: gürültü ve osilatörle anında üretilir. */
const EFFECTS = {
  // [gürültü süzgeci Hz, gürültü süresi, gürültü şiddeti, ton Hz, ton bitiş Hz, ton süresi, ton şiddeti]
  place: [900, 0.09, 0.5, 170, 70, 0.1, 0.5],
  hit: [2400, 0.12, 0.7, 210, 60, 0.16, 0.7],
  break: [1700, 0.4, 0.9, 120, 45, 0.2, 0.5],
  collapse: [420, 2.4, 1.6, 60, 24, 1.8, 1.2],
  crack: [1500, 0.7, 0.9, 95, 30, 0.8, 0.7],
  rustle: [4200, 0.5, 0.35, 0, 0, 0, 0],
  mortar: [650, 0.2, 0.45, 0, 0, 0, 0],
  dig: [520, 0.3, 0.7, 90, 50, 0.1, 0.25],
  step: [480, 0.07, 0.16, 0, 0, 0, 0],
  swing: [900, 0.2, 0.18, 0, 0, 0, 0],
  click: [3000, 0.02, 0.2, 700, 500, 0.03, 0.12],
};
/** [dalga, Hz, şiddet 1'de Hz, süzgeç Hz, gürültü payı, ses düzeyi] */
const LOOPS = {
  engine: ['sawtooth', 38, 78, 420, 0.25, 0.3],
  saw: ['sawtooth', 110, 420, 5200, 0.7, 0.24],
  pour: ['sine', 60, 60, 1100, 1.6, 0.2],
};

export class Sound {
  constructor() {
    this.volume = 0.7;
    this.ears = { x: 0, y: 0, z: 0, yaw: 0 };
    this.loops = new Map();
    this.last = new Map();
  }

  /** Tarayıcı, sesi ancak kullanıcı tıklayınca açar. */
  start() {
    if (this.context) return this.context.resume();
    this.context = new AudioContext();
    this.master = this.context.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.context.destination);
    const length = this.context.sampleRate * 2;
    this.noise = this.context.createBuffer(1, length, this.context.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return undefined;
  }

  setVolume(value) {
    this.volume = value;
    if (this.master) this.master.gain.value = value;
  }

  placement(position) {
    if (!position) return { gain: 1, pan: 0 };
    const [dx, dy, dz] = [position.x - this.ears.x, position.y - this.ears.y, position.z - this.ears.z];
    const distance = Math.hypot(dx, dy, dz);
    const right = dx * Math.cos(this.ears.yaw) - dz * Math.sin(this.ears.yaw);
    return { gain: Math.min(1, 3 / Math.max(1, distance)) * (distance > 60 ? 0 : 1), pan: Math.max(-0.8, Math.min(0.8, right / Math.max(2, distance))) };
  }

  noiseSource(target, frequency, loop = false) {
    const source = this.context.createBufferSource();
    source.buffer = this.noise;
    source.loop = loop;
    const filter = this.context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = frequency;
    source.connect(filter).connect(target);
    return { source, filter };
  }

  play(name, position = null, weight = 3) {
    if (!this.context || this.context.state !== 'running') return;
    const now = this.context.currentTime;
    if (now - (this.last.get(name) ?? -1) < 0.045) return;
    this.last.set(name, now);
    const { gain, pan } = this.placement(position);
    if (gain < 0.03) return;
    const [cut, noiseTime, noiseLevel, from, to, toneTime, toneLevel] = EFFECTS[name];
    const heavy = Math.min(1.5, 0.6 + Math.log10(1 + weight) * 0.45);
    const output = this.context.createGain();
    output.gain.value = gain * heavy;
    const panner = this.context.createStereoPanner();
    panner.pan.value = pan;
    output.connect(panner).connect(this.master);
    const envelope = (level, time) => {
      const node = this.context.createGain();
      node.gain.setValueAtTime(level, now);
      node.gain.exponentialRampToValueAtTime(0.0008, now + time);
      node.connect(output);
      return node;
    };
    const { source } = this.noiseSource(envelope(noiseLevel, noiseTime), (cut * (0.85 + Math.random() * 0.3)) / Math.sqrt(heavy));
    source.start(now, Math.random());
    source.stop(now + noiseTime);
    if (!toneTime) return;
    const tone = this.context.createOscillator();
    tone.type = 'triangle';
    tone.frequency.setValueAtTime(from / heavy, now);
    tone.frequency.exponentialRampToValueAtTime(to / heavy, now + toneTime);
    tone.connect(envelope(toneLevel, toneTime));
    tone.start(now);
    tone.stop(now + toneTime);
  }

  /** Sürekli ses; her karede çağrılır, çağrılmadığında kendiliğinden susar. */
  loop(key, kind, position, power) {
    if (!this.context || this.context.state !== 'running') return;
    const [wave, low, high, cut, noisy, level] = LOOPS[kind];
    let item = this.loops.get(key);
    if (!item) {
      const gain = this.context.createGain();
      gain.gain.value = 0;
      gain.connect(this.master);
      const tone = this.context.createOscillator();
      tone.type = wave;
      const filter = this.context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = cut;
      tone.connect(filter).connect(gain);
      const hiss = this.context.createGain();
      hiss.gain.value = noisy;
      hiss.connect(gain);
      const { source } = this.noiseSource(hiss, cut, true);
      tone.start();
      source.start();
      item = { gain, tone, source };
      this.loops.set(key, item);
    }
    item.fresh = true;
    const now = this.context.currentTime;
    item.tone.frequency.setTargetAtTime(low + (high - low) * power, now, 0.12);
    item.gain.gain.setTargetAtTime(level * (0.45 + power * 0.55) * this.placement(position).gain, now, 0.08);
  }

  endFrame() {
    for (const [key, item] of this.loops) {
      if (item.fresh) {
        item.fresh = false;
        item.quiet = 0;
        continue;
      }
      item.gain.gain.setTargetAtTime(0, this.context.currentTime, 0.08);
      item.quiet = (item.quiet ?? 0) + 1;
      if (item.quiet < 90) continue;
      item.tone.stop();
      item.source.stop();
      item.gain.disconnect();
      this.loops.delete(key);
    }
  }
}
