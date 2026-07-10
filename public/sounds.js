// ==========================================
// FRAGZONE Sound System - Procedural Audio
// Uses Web Audio API to generate all sounds
// No external audio files needed!
// ==========================================

class SoundSystem {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.masterVolume = 0.5;
  }

  init() {
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) {
      console.warn('Web Audio not supported');
      this.enabled = false;
    }
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }


  // Pistol shot - sharp crack
  playPistol() {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    const osc = this.ctx.createOscillator();
    const noise = this.createNoise(0.08);
    gain.connect(this.ctx.destination);
    gain.gain.setValueAtTime(this.masterVolume * 0.4, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    osc.connect(gain); osc.frequency.setValueAtTime(800, t);
    osc.frequency.exponentialRampToValueAtTime(200, t + 0.05);
    osc.start(t); osc.stop(t + 0.1);
    noise.connect(gain); noise.start(t); noise.stop(t + 0.08);
  }

  // SMG shot - rapid light pops
  playSMG() {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    const noise = this.createNoise(0.05);
    gain.connect(this.ctx.destination);
    gain.gain.setValueAtTime(this.masterVolume * 0.25, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    noise.connect(gain); noise.start(t); noise.stop(t + 0.05);
  }

  // Shotgun blast - heavy boom
  playShotgun() {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    const osc = this.ctx.createOscillator();
    const noise = this.createNoise(0.2);
    gain.connect(this.ctx.destination);
    gain.gain.setValueAtTime(this.masterVolume * 0.6, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    osc.connect(gain); osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(50, t + 0.15);
    osc.start(t); osc.stop(t + 0.2);
    noise.connect(gain); noise.start(t); noise.stop(t + 0.2);
  }


  // Sniper shot - high powered crack with echo
  playSniper() {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    const osc = this.ctx.createOscillator();
    const noise = this.createNoise(0.15);
    gain.connect(this.ctx.destination);
    gain.gain.setValueAtTime(this.masterVolume * 0.5, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    osc.connect(gain); osc.frequency.setValueAtTime(2000, t);
    osc.frequency.exponentialRampToValueAtTime(100, t + 0.1);
    osc.start(t); osc.stop(t + 0.15);
    noise.connect(gain); noise.start(t); noise.stop(t + 0.15);
    // Echo
    const delay = this.ctx.createDelay();
    delay.delayTime.value = 0.15;
    const echoGain = this.ctx.createGain();
    echoGain.gain.value = 0.2;
    gain.connect(delay); delay.connect(echoGain); echoGain.connect(this.ctx.destination);
  }

  // Rocket launcher - deep whoosh + boom
  playRocket() {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    const osc = this.ctx.createOscillator();
    const noise = this.createNoise(0.4);
    gain.connect(this.ctx.destination);
    gain.gain.setValueAtTime(this.masterVolume * 0.6, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    osc.connect(gain); osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(80, t);
    osc.frequency.linearRampToValueAtTime(40, t + 0.4);
    osc.start(t); osc.stop(t + 0.5);
    noise.connect(gain); noise.start(t); noise.stop(t + 0.4);
  }

  // Explosion (for rocket impact)
  playExplosion() {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    const noise = this.createNoise(0.6);
    const osc = this.ctx.createOscillator();
    gain.connect(this.ctx.destination);
    gain.gain.setValueAtTime(this.masterVolume * 0.7, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    noise.connect(gain); noise.start(t); noise.stop(t + 0.6);
    osc.connect(gain); osc.frequency.setValueAtTime(60, t);
    osc.frequency.exponentialRampToValueAtTime(20, t + 0.5);
    osc.start(t); osc.stop(t + 0.5);
  }


  // Hit sound - quick thud
  playHit() {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    const osc = this.ctx.createOscillator();
    gain.connect(this.ctx.destination);
    gain.gain.setValueAtTime(this.masterVolume * 0.3, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    osc.connect(gain); osc.frequency.setValueAtTime(400, t);
    osc.frequency.exponentialRampToValueAtTime(100, t + 0.08);
    osc.start(t); osc.stop(t + 0.1);
  }

  // Damage taken - low thud
  playDamage() {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    const osc = this.ctx.createOscillator();
    gain.connect(this.ctx.destination);
    gain.gain.setValueAtTime(this.masterVolume * 0.35, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    osc.connect(gain); osc.type = 'sine';
    osc.frequency.setValueAtTime(200, t);
    osc.frequency.exponentialRampToValueAtTime(60, t + 0.12);
    osc.start(t); osc.stop(t + 0.15);
  }

  // Kill sound - triumphant ding
  playKill() {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    gain.connect(this.ctx.destination);
    gain.gain.setValueAtTime(this.masterVolume * 0.3, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    [800, 1000, 1200].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      osc.connect(gain); osc.frequency.value = freq;
      osc.start(t + i * 0.07); osc.stop(t + 0.15 + i * 0.07);
    });
  }

  // Pickup sound - ascending chime
  playPickup() {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    gain.connect(this.ctx.destination);
    gain.gain.setValueAtTime(this.masterVolume * 0.25, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    [600, 900, 1200].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      osc.connect(gain); osc.frequency.value = freq;
      osc.start(t + i * 0.05); osc.stop(t + 0.1 + i * 0.05);
    });
  }


  // Reload sound
  playReload() {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    gain.connect(this.ctx.destination);
    gain.gain.setValueAtTime(this.masterVolume * 0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    // Click
    const osc1 = this.ctx.createOscillator();
    osc1.connect(gain); osc1.frequency.value = 1500;
    osc1.start(t); osc1.stop(t + 0.02);
    // Slide
    const osc2 = this.ctx.createOscillator();
    osc2.connect(gain); osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(300, t + 0.1);
    osc2.frequency.linearRampToValueAtTime(600, t + 0.2);
    osc2.start(t + 0.1); osc2.stop(t + 0.2);
  }

  // Weapon switch click
  playSwitch() {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    gain.connect(this.ctx.destination);
    gain.gain.setValueAtTime(this.masterVolume * 0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    const osc = this.ctx.createOscillator();
    osc.connect(gain); osc.frequency.value = 2000;
    osc.start(t); osc.stop(t + 0.03);
  }

  // Footstep
  playFootstep() {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    gain.connect(this.ctx.destination);
    gain.gain.setValueAtTime(this.masterVolume * 0.08, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    const noise = this.createNoise(0.04);
    noise.connect(gain); noise.start(t); noise.stop(t + 0.04);
  }

  // Jump sound
  playJump() {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    const osc = this.ctx.createOscillator();
    gain.connect(this.ctx.destination);
    gain.gain.setValueAtTime(this.masterVolume * 0.15, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    osc.connect(gain);
    osc.frequency.setValueAtTime(200, t);
    osc.frequency.exponentialRampToValueAtTime(500, t + 0.1);
    osc.start(t); osc.stop(t + 0.15);
  }

  // Helper: create white noise source
  createNoise(duration) {
    const bufferSize = this.ctx.sampleRate * duration;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    return source;
  }

  // Play weapon sound by name
  playWeaponSound(weapon) {
    switch (weapon) {
      case 'pistol': this.playPistol(); break;
      case 'smg': this.playSMG(); break;
      case 'shotgun': this.playShotgun(); break;
      case 'sniper': this.playSniper(); break;
      case 'rocket': this.playRocket(); break;
    }
  }
}

// Global sound system instance
const sounds = new SoundSystem();
