'use strict';

(() => {
  const WIDTH = 960;
  const HEIGHT = 540;
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const TAU = Math.PI * 2;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const lerp = (a, b, amount) => a + (b - a) * amount;
  const random = (min, max) => min + Math.random() * (max - min);

  const LEVELS = [
    { name: 'The Firing Pit', shafts: 2, nodes: 2, fogSpeed: 14, cracks: 0, gustEvery: 0, glazes: ['ochre', 'cobalt'], ordered: false, intro: 'A quiet kiln. Learn the rhythm of the boil.' },
    { name: 'Stress Fractures', shafts: 3, nodes: 2, fogSpeed: 17, cracks: 8.5, gustEvery: 0, glazes: ['cobalt', 'ochre', 'cobalt'], ordered: false, intro: 'The old brickwork is beginning to move.' },
    { name: 'Cross-Draft', shafts: 4, nodes: 3, fogSpeed: 19, cracks: 6.5, gustEvery: 13, glazes: ['cobalt', 'ochre', 'ochre', 'cobalt'], ordered: false, intro: 'Read the glaze. Watch for the kiln wind.' },
    { name: 'The Master Kiln', shafts: 5, nodes: 3, fogSpeed: 10, cracks: 6, gustEvery: 11, glazes: ['cobalt', 'ochre', 'cobalt', 'ochre', 'cobalt'], ordered: true, intro: 'Five readings. Lock them in ascending order.' }
  ];

  const game = {
    state: 'MENU',
    selectedLevel: 0,
    levelIndex: 0,
    level: null,
    selected: { shaft: 0, node: 0 },
    held: false,
    pointerHeld: false,
    pointer: { x: -1, y: -1 },
    integrity: 3,
    cracks: [],
    heatPockets: [],
    pocketPairs: new Set(),
    bubbles: [],
    sparks: [],
    wind: [],
    fogFront: -130,
    fogRight: WIDTH + 130,
    fogPercent: 0,
    globalTime: 0,
    levelTime: 0,
    totalTime: 0,
    gustTimer: 0,
    gustLeft: 0,
    crackTimer: 0,
    shake: 0,
    message: '',
    messageTimer: 0,
    damageReason: '',
    lastFrame: 0
  };

  class HypsometerTube {
    constructor(index, x, target, nodeCount, glaze) {
      this.index = index;
      this.x = x;
      this.y = 148;
      this.width = 52;
      this.height = 294;
      this.target = target;
      this.reading = 0;
      this.locked = false;
      this.glaze = glaze;
      this.nodes = Array.from({ length: nodeCount }, (_, nodeIndex) => new BurnerNode(this, nodeIndex, nodeCount, glaze));
      this.targetAlpha = 1;
    }

    get pressure() {
      return this.nodes.reduce((highest, node) => Math.max(highest, node.pressure), 0);
    }

    draw() {
      const x = this.x;
      const y = this.y;
      const liquidLevel = Math.max(this.reading / 1000, this.pressure * .22);
      const fillTop = y + this.height - 18 - (this.height - 54) * clamp(liquidLevel, 0, 1);
      ctx.save();

      ctx.fillStyle = 'rgba(0,0,0,.24)';
      ctx.fillRect(x - 15, y + this.height + 5, this.width + 30, 8);

      ctx.fillStyle = '#473126';
      ctx.fillRect(x - 5, y - 10, this.width + 10, 21);
      ctx.fillRect(x - 5, y + this.height - 10, this.width + 10, 21);
      ctx.fillStyle = this.glaze === 'cobalt' ? '#375c67' : '#9a6535';
      ctx.fillRect(x - 2, y - 7, this.width + 4, 15);
      ctx.fillRect(x - 2, y + this.height - 7, this.width + 4, 15);
      ctx.fillStyle = this.glaze === 'cobalt' ? '#8bb0ae' : '#e0b370';
      ctx.fillRect(x + 2, y - 5, 6, 3);

      ctx.fillStyle = 'rgba(145, 202, 195, .08)';
      ctx.fillRect(x, y, this.width, this.height);
      ctx.strokeStyle = 'rgba(206, 229, 208, .58)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, this.width, this.height);
      ctx.strokeStyle = 'rgba(255,255,255,.2)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 7, y + 4);
      ctx.lineTo(x + 7, y + this.height - 4);
      ctx.stroke();

      ctx.save();
      ctx.beginPath();
      ctx.rect(x + 2, y + 2, this.width - 4, this.height - 4);
      ctx.clip();
      const liquid = ctx.createLinearGradient(0, fillTop, 0, y + this.height);
      liquid.addColorStop(0, '#dbad63');
      liquid.addColorStop(1, '#a7462b');
      ctx.fillStyle = liquid;
      ctx.fillRect(x + 2, fillTop, this.width - 4, y + this.height - fillTop);
      ctx.fillStyle = 'rgba(250,220,159,.75)';
      ctx.fillRect(x + 3, fillTop, this.width - 6, 2);
      ctx.restore();

      ctx.strokeStyle = 'rgba(229, 207, 165, .62)';
      ctx.lineWidth = 1;
      for (let tick = 0; tick <= 10; tick += 1) {
        const tickY = y + 16 + tick * 25;
        const length = tick % 2 === 0 ? 11 : 6;
        ctx.beginPath();
        ctx.moveTo(x + this.width - length, tickY);
        ctx.lineTo(x + this.width - 2, tickY);
        ctx.stroke();
        if (tick % 2 === 0) {
          ctx.fillStyle = 'rgba(232,214,178,.56)';
          ctx.font = '8px "DM Mono", monospace';
          ctx.fillText(String(1000 - tick * 100), x + this.width - 33, tickY - 3);
        }
      }

      ctx.fillStyle = 'rgba(230, 211, 176, .62)';
      ctx.font = '9px "DM Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`S${String(this.index + 1).padStart(2, '0')}`, x + this.width / 2, y - 16);
      ctx.restore();

      this.nodes.forEach(node => node.draw());
      drawTargetIndicator(this);
    }
  }

  class BurnerNode {
    constructor(tube, index, count, glaze) {
      this.tube = tube;
      this.index = index;
      this.glaze = glaze;
      this.temp = 20;
      this.boilTemp = 72 + ((tube.index + index) % 3) * 2;
      this.maxTemp = 102;
      this.dampened = false;
      this.damageLock = 0;
      this.crackGrace = 0;
      this.center = {
        x: tube.x + tube.width / 2,
        y: tube.y + tube.height - 42 - index * (count > 1 ? 36 : 0)
      };
    }

    get heatingRate() { return this.glaze === 'cobalt' ? 13.2 : 6.6; }
    get coolingRate() { return this.glaze === 'cobalt' ? 10.5 : 3.5; }
    get pressure() {
      if (this.dampened) return 0;
      return clamp((this.temp - this.boilTemp + 12) / 40, 0, 1);
    }

    update(dt, isHeating) {
      this.damageLock = Math.max(0, this.damageLock - dt);
      this.crackGrace = Math.max(0, this.crackGrace - dt);
      if (game.level?.ordered && game.level.indexToCalibrate !== this.tube.index) isHeating = false;
      if (this.dampened) isHeating = false;

      if (isHeating && !this.tube.locked) {
        this.temp += this.heatingRate * dt;
      } else {
        this.temp = Math.max(20, this.temp - this.coolingRate * dt);
      }
      this.temp = Math.min(this.temp, this.maxTemp + 5);

      if (!this.tube.locked && !this.dampened && this.temp >= this.maxTemp && this.damageLock <= 0) {
        damageChamber(this.tube, this, 'overheat');
      }

      if (!this.tube.locked && this.pressure > .2 && Math.random() < dt * (1.5 + this.pressure * 9)) {
        const glassX = this.tube.x + 8 + Math.random() * (this.tube.width - 16);
        game.bubbles.push({ x: glassX, y: this.tube.y + this.tube.height - 12, radius: random(1.3, 3), speed: random(24, 55) * (1 + this.pressure), alpha: random(.35, .8) });
      }
    }

    draw() {
      const { x, y } = this.center;
      const active = game.selected.shaft === this.tube.index && game.selected.node === this.index;
      const cobalt = this.glaze === 'cobalt';
      const color = this.dampened ? '#839390' : cobalt ? '#78aeb6' : '#daa15d';
      const heat = clamp((this.temp - 30) / 65, 0, 1);

      ctx.save();
      if (heat > .2 && !this.dampened) {
        ctx.shadowColor = '#ee6d35';
        ctx.shadowBlur = 7 + heat * 18;
      }
      ctx.fillStyle = '#211513';
      ctx.strokeStyle = color;
      ctx.lineWidth = active ? 2 : 1;
      ctx.beginPath();
      ctx.roundRect(x - 13, y - 12, 26, 24, 5);
      ctx.fill();
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.fillStyle = this.dampened ? '#778781' : `rgb(${Math.round(123 + heat * 112)}, ${Math.round(78 + heat * 42)}, ${Math.round(47 + heat * 13)})`;
      ctx.beginPath();
      ctx.arc(x, y, 6 + heat * 2, 0, TAU);
      ctx.fill();
      if (active) {
        const pulse = 1 + Math.sin(game.globalTime * 5) * .1;
        ctx.strokeStyle = '#ffd38a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x, y, 18 * pulse, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = '#ffd38a';
        ctx.font = '8px "DM Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${Math.round(this.temp)}°`, x, y - 20);
      }
      if (this.dampened) {
        ctx.strokeStyle = '#b7c5b9';
        ctx.beginPath();
        ctx.moveTo(x - 4, y);
        ctx.lineTo(x + 4, y);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  class ThermalCrack {
    constructor() {
      this.id = ThermalCrack.nextId++;
      this.x = random(160, 800);
      this.age = 0;
      this.life = 5.5;
      this.points = [{ x: this.x, y: HEIGHT - 70 }];
      let x = this.x;
      for (let y = HEIGHT - 94; y > 145; y -= random(19, 34)) {
        x = clamp(x + random(-28, 28), 95, 865);
        this.points.push({ x, y });
      }
    }

    update(dt) { this.age += dt; }

    visibleSegments() {
      return Math.min(this.points.length - 1, Math.floor((this.age / this.life) * this.points.length));
    }

    draw() {
      const visible = this.visibleSegments();
      if (visible <= 0) return;
      ctx.save();
      ctx.strokeStyle = '#ff8447';
      ctx.shadowColor = '#fa572b';
      ctx.shadowBlur = 10;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(this.points[0].x, this.points[0].y);
      for (let i = 1; i <= visible; i += 1) ctx.lineTo(this.points[i].x, this.points[i].y);
      ctx.stroke();
      ctx.restore();
    }
  }
  ThermalCrack.nextId = 1;

  class FogLayer {
    draw() {
      if (!game.level || game.state !== 'PLAYING') return;
      if (game.level.index === 3) {
        drawFogBank(game.fogFront, -1, .34);
        drawFogBank(game.fogRight, 1, .31);
      } else {
        drawFogBank(game.fogFront, -1, .32);
      }
    }
  }

  const fogLayer = new FogLayer();

  function drawFogBank(front, direction, opacity) {
    const edge = clamp(front, -100, WIDTH + 100);
    const left = direction < 0 ? -100 : edge;
    const right = direction < 0 ? edge : WIDTH + 100;
    if (right <= left) return;
    ctx.save();
    ctx.beginPath();
    const baseY = 208;
    ctx.moveTo(left, HEIGHT);
    ctx.lineTo(left, baseY + Math.sin((left + game.globalTime * 18) * .018) * 15);
    for (let x = left; x <= right + 30; x += 30) {
      const wave = Math.sin((x + game.globalTime * 18) * .018) * 15 + Math.sin((x - game.globalTime * 9) * .035) * 7;
      ctx.lineTo(x, baseY + wave);
    }
    ctx.lineTo(right, HEIGHT);
    ctx.closePath();
    const gradient = ctx.createLinearGradient(0, baseY, 0, HEIGHT);
    gradient.addColorStop(0, `rgba(207, 173, 133, ${opacity * .43})`);
    gradient.addColorStop(.38, `rgba(151, 117, 95, ${opacity * .72})`);
    gradient.addColorStop(1, `rgba(74, 54, 48, ${opacity})`);
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.restore();
  }

  class AudioEngine {
    constructor() {
      this.context = null;
      this.bubbleOscillator = null;
      this.bubbleGain = null;
    }

    unlock() {
      if (!this.context) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (AudioContext) this.context = new AudioContext();
      }
      if (this.context?.state === 'suspended') this.context.resume();
    }

    tone(frequency, duration, type, volume, endFrequency) {
      if (!this.context) return;
      const oscillator = this.context.createOscillator();
      const gain = this.context.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, this.context.currentTime);
      if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(endFrequency, this.context.currentTime + duration);
      gain.gain.setValueAtTime(volume, this.context.currentTime);
      gain.gain.exponentialRampToValueAtTime(.001, this.context.currentTime + duration);
      oscillator.connect(gain).connect(this.context.destination);
      oscillator.start();
      oscillator.stop(this.context.currentTime + duration);
    }

    noise(duration, volume, frequency) {
      if (!this.context) return;
      const size = Math.floor(this.context.sampleRate * duration);
      const buffer = this.context.createBuffer(1, size, this.context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < size; i += 1) data[i] = Math.random() * 2 - 1;
      const source = this.context.createBufferSource();
      const filter = this.context.createBiquadFilter();
      const gain = this.context.createGain();
      source.buffer = buffer;
      filter.type = 'lowpass';
      filter.frequency.value = frequency;
      gain.gain.setValueAtTime(volume, this.context.currentTime);
      gain.gain.exponentialRampToValueAtTime(.001, this.context.currentTime + duration);
      source.connect(filter).connect(gain).connect(this.context.destination);
      source.start();
    }

    hiss() { this.noise(.38, .11, 1500); }
    clink() { this.tone(1050, .24, 'sine', .09, 720); }
    shatter() { this.noise(.62, .2, 4300); this.tone(170, .42, 'triangle', .12, 42); }
    bubble(amount) {
      if (!this.context) return;
      if (!this.bubbleOscillator) {
        this.bubbleOscillator = this.context.createOscillator();
        this.bubbleGain = this.context.createGain();
        this.bubbleOscillator.type = 'sine';
        this.bubbleOscillator.frequency.value = 58;
        this.bubbleGain.gain.value = 0;
        this.bubbleOscillator.connect(this.bubbleGain).connect(this.context.destination);
        this.bubbleOscillator.start();
      }
      this.bubbleGain.gain.setTargetAtTime(amount * .025, this.context.currentTime, .12);
      this.bubbleOscillator.frequency.setTargetAtTime(42 + amount * 42, this.context.currentTime, .1);
    }

    reset() {
      if (this.bubbleGain && this.context) this.bubbleGain.gain.setTargetAtTime(0, this.context.currentTime, .05);
    }
  }

  const audio = new AudioEngine();

  function createLevel(index) {
    const config = LEVELS[index];
    const targets = [150, 300, 450, 600, 750];
    const spacing = 150;
    const tubes = Array.from({ length: config.shafts }, (_, shaftIndex) => {
      const x = WIDTH / 2 + (shaftIndex - (config.shafts - 1) / 2) * spacing - 26;
      return new HypsometerTube(shaftIndex, x, targets[shaftIndex], config.nodes, config.glazes[shaftIndex]);
    });
    return { ...config, index, indexToCalibrate: 0, tubes };
  }

  function startLevel(index) {
    if (game.state === 'MENU') game.totalTime = 0;
    game.levelIndex = clamp(index, 0, LEVELS.length - 1);
    game.level = createLevel(game.levelIndex);
    game.state = 'PLAYING';
    game.integrity = 3;
    game.selected = { shaft: 0, node: 0 };
    game.held = false;
    game.pointerHeld = false;
    game.cracks = [];
    game.heatPockets = [];
    game.pocketPairs = new Set();
    game.bubbles = [];
    game.sparks = [];
    game.wind = [];
    game.fogFront = -130;
    game.fogRight = WIDTH + 130;
    game.fogPercent = 0;
    game.levelTime = 0;
    game.gustTimer = 0;
    game.gustLeft = 0;
    game.crackTimer = random(2.5, 5);
    game.shake = 0;
    game.message = game.level.intro;
    game.messageTimer = 3.4;
    game.damageReason = '';
    audio.reset();
  }

  function getSelectedNode() {
    return game.level?.tubes[game.selected.shaft]?.nodes[game.selected.node] || null;
  }

  function allCalibrated() {
    return game.level.tubes.every(tube => tube.locked);
  }

  function completeLevel() {
    if (game.state !== 'PLAYING' || !allCalibrated()) return;
    game.held = false;
    game.state = 'LEVEL_COMPLETE';
    game.totalTime += game.levelTime;
    audio.clink();
  }

  function setMessage(text, duration = 1.5) {
    game.message = text;
    game.messageTimer = duration;
  }

  function releaseHeat() {
    if (!game.held || game.state !== 'PLAYING') return;
    game.held = false;
    const node = getSelectedNode();
    if (!node || node.dampened || node.tube.locked) return;
    node.crackGrace = .35;
    if (game.level.ordered && game.level.indexToCalibrate !== node.tube.index) {
      setMessage('THE MASTER KILN REQUIRES ASCENDING ORDER', 1.8);
      return;
    }
    const margin = 5.5;
    if (node.temp >= node.boilTemp - margin && node.temp <= node.boilTemp + 8) {
      node.tube.reading = node.tube.target;
      node.tube.locked = true;
      node.temp = node.boilTemp;
      node.tube.nodes.forEach(other => { other.dampened = true; });
      createSparks(node.center.x, node.center.y, '#f3c477', 12);
      audio.clink();
      if (game.level.ordered) game.level.indexToCalibrate += 1;
      setMessage(`SHAFT ${String(node.tube.index + 1).padStart(2, '0')} CALIBRATED · ${node.tube.target} M`, 2);
      completeLevel();
    } else if (node.temp < node.boilTemp - margin) {
      setMessage('READING TOO COLD — HOLD A LITTLE LONGER', 1.2);
    } else {
      setMessage('MISSED THE BOIL WINDOW — VENT AND TRY AGAIN', 1.6);
      audio.hiss();
    }
  }

  function toggleDampening(node = getSelectedNode()) {
    if (!node || node.tube.locked || game.state !== 'PLAYING') return;
    node.dampened = !node.dampened;
    if (node.dampened) {
      node.temp = 20;
      if (game.held) game.held = false;
      audio.hiss();
      setMessage('BURNER DAMPENED · PRESSURE RELEASED');
    } else {
      setMessage('BURNER RE-LIT · HANDLE WITH CARE');
    }
  }

  function vent(node = getSelectedNode()) {
    if (!node || node.tube.locked || game.state !== 'PLAYING') return;
    node.temp = Math.max(20, node.temp - 25);
    game.held = false;
    createSparks(node.center.x, node.center.y - 12, '#ddd1bc', 5);
    audio.hiss();
    setMessage('STEAM VENTED');
  }

  function damageChamber(tube, node, reason) {
    if (node.damageLock > 0 || game.state !== 'PLAYING') return;
    node.damageLock = 2.5;
    node.temp = reason === 'overheat' ? 45 : Math.max(20, node.temp - 28);
    if (reason === 'crack') node.tube.nodes.forEach(other => { if (!other.dampened) other.temp = Math.max(20, other.temp - 26); });
    game.integrity -= 1;
    game.shake = reason === 'overheat' ? 11 : 7;
    createSparks(tube.x + tube.width / 2, tube.y + tube.height / 2, '#ff8147', 22);
    audio.shatter();
    setMessage(reason === 'overheat' ? 'GLAZE FRACTURED · CHAMBER INTEGRITY LOST' : 'THERMAL CRACK HIT · SHAFT VENTED', 2);
    if (game.integrity <= 0) {
      game.held = false;
      game.damageReason = 'The chamber integrity shattered.';
      game.state = 'GAME_OVER';
      audio.reset();
    }
  }

  function createSparks(x, y, color, count) {
    for (let i = 0; i < count; i += 1) {
      game.sparks.push({ x, y, vx: random(-85, 85), vy: random(-120, 35), life: random(.25, .75), maxLife: .75, color });
    }
  }

  function update(dt) {
    game.globalTime += dt;
    game.shake = Math.max(0, game.shake - dt * 25);
    game.messageTimer = Math.max(0, game.messageTimer - dt);
    game.sparks.forEach(particle => {
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vy += 120 * dt;
    });
    game.sparks = game.sparks.filter(particle => particle.life > 0);

    if (game.state !== 'PLAYING') return;
    game.levelTime += dt;
    const config = game.level;

    if (config.index === 3) {
      game.fogFront += config.fogSpeed * dt;
      game.fogRight -= config.fogSpeed * dt;
      game.fogPercent = clamp((game.fogFront - 180) / 3.05, 0, 100);
    } else {
      const gustBoost = game.gustLeft > 0 ? 2.1 : 1;
      game.fogFront += config.fogSpeed * gustBoost * dt;
      game.fogPercent = clamp(((game.fogFront + 130) / (WIDTH + 200)) * 100, 0, 100);
    }

    if (config.gustEvery > 0) {
      game.gustTimer += dt;
      if (game.gustTimer >= config.gustEvery) {
        game.gustTimer = 0;
        game.gustLeft = 3.2;
        setMessage('CROSS-DRAFT · INDICATORS OBSCURED', 2);
        for (let i = 0; i < 15; i += 1) game.wind.push({ x: random(0, WIDTH), y: random(125, 465), vx: random(110, 230), life: random(.5, 1.2) });
      }
    }
    game.gustLeft = Math.max(0, game.gustLeft - dt);
    game.wind.forEach(streak => { streak.x += streak.vx * dt; streak.life -= dt; });
    game.wind = game.wind.filter(streak => streak.life > 0 && streak.x < WIDTH + 30);

    if (config.cracks > 0) {
      game.crackTimer -= dt;
      if (game.crackTimer <= 0) {
        game.cracks.push(new ThermalCrack());
        game.crackTimer = config.cracks * random(.72, 1.32);
      }
    }
    game.cracks.forEach(crack => crack.update(dt));
    game.cracks = game.cracks.filter(crack => crack.age < crack.life);
    if (config.index === 3) updateHeatPockets(dt);

    const selected = getSelectedNode();
    config.tubes.forEach(tube => tube.nodes.forEach(node => node.update(dt, game.held && node === selected)));
    if (selected) audio.bubble(selected.pressure);

    game.bubbles.forEach(bubble => {
      bubble.y -= bubble.speed * dt;
      bubble.x += Math.sin(game.globalTime * 3 + bubble.y) * 5 * dt;
      bubble.alpha -= dt * .12;
    });
    game.bubbles = game.bubbles.filter(bubble => bubble.y > 152 && bubble.alpha > 0);

    game.cracks.forEach(crack => {
      const visible = crack.visibleSegments();
      for (const tube of config.tubes) {
        if (tube.locked || tube.pressure <= .18 || tube.nodes.some(node => node.crackGrace > 0)) continue;
        const rect = { left: tube.x - 4, right: tube.x + tube.width + 4, top: tube.y, bottom: tube.y + tube.height };
        let hit = false;
        for (let i = 0; i < visible; i += 1) {
          if (segmentIntersectsRect(crack.points[i], crack.points[i + 1], rect)) { hit = true; break; }
        }
        if (hit) {
          crack.age = crack.life;
          damageChamber(tube, tube.nodes.find(node => !node.dampened && node.pressure > .18), 'crack');
        }
      }
    });

    if (game.fogPercent >= 100 && game.state === 'PLAYING') {
      game.held = false;
      game.damageReason = 'The drifting kiln fog swallowed the target markers.';
      game.state = 'GAME_OVER';
      audio.reset();
    }
  }

  function segmentIntersectsRect(a, b, rect) {
    let t0 = 0;
    let t1 = 1;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const p = [-dx, dx, -dy, dy];
    const q = [a.x - rect.left, rect.right - a.x, a.y - rect.top, rect.bottom - a.y];
    for (let i = 0; i < 4; i += 1) {
      if (p[i] === 0) {
        if (q[i] < 0) return false;
      } else {
        const ratio = q[i] / p[i];
        if (p[i] < 0) t0 = Math.max(t0, ratio);
        else t1 = Math.min(t1, ratio);
        if (t0 > t1) return false;
      }
    }
    return true;
  }

  function updateHeatPockets(dt) {
    for (let first = 0; first < game.cracks.length; first += 1) {
      const a = game.cracks[first];
      for (let second = first + 1; second < game.cracks.length; second += 1) {
        const b = game.cracks[second];
        const key = `${Math.min(a.id, b.id)}:${Math.max(a.id, b.id)}`;
        if (game.pocketPairs.has(key)) continue;
        let intersection = null;
        for (let i = 0; i < a.visibleSegments() && !intersection; i += 1) {
          for (let j = 0; j < b.visibleSegments(); j += 1) {
            intersection = segmentIntersection(a.points[i], a.points[i + 1], b.points[j], b.points[j + 1]);
            if (intersection) break;
          }
        }
        if (intersection) {
          game.pocketPairs.add(key);
          game.heatPockets.push({ ...intersection, life: 4.5, maxLife: 4.5 });
          createSparks(intersection.x, intersection.y, '#ff9a53', 9);
        }
      }
    }

    game.heatPockets.forEach(pocket => {
      pocket.life -= dt;
      game.level.tubes.forEach(tube => tube.nodes.forEach(node => {
        if (!tube.locked && !node.dampened && Math.hypot(node.center.x - pocket.x, node.center.y - pocket.y) < 62) {
          node.temp = Math.min(node.maxTemp + 5, node.temp + 4 * dt);
        }
      }));
    });
    game.heatPockets = game.heatPockets.filter(pocket => pocket.life > 0);
  }

  function segmentIntersection(a, b, c, d) {
    const denominator = (a.x - b.x) * (c.y - d.y) - (a.y - b.y) * (c.x - d.x);
    if (Math.abs(denominator) < .001) return null;
    const determinantA = a.x * b.y - a.y * b.x;
    const determinantB = c.x * d.y - c.y * d.x;
    const x = (determinantA * (c.x - d.x) - (a.x - b.x) * determinantB) / denominator;
    const y = (determinantA * (c.y - d.y) - (a.y - b.y) * determinantB) / denominator;
    if (x < Math.min(a.x, b.x) || x > Math.max(a.x, b.x) || y < Math.min(a.y, b.y) || y > Math.max(a.y, b.y)) return null;
    if (x < Math.min(c.x, d.x) || x > Math.max(c.x, d.x) || y < Math.min(c.y, d.y) || y > Math.max(c.y, d.y)) return null;
    return { x, y };
  }

  function render() {
    ctx.setTransform(canvas.width / WIDTH, 0, 0, canvas.height / HEIGHT, 0, 0);
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.save();
    if (game.shake > 0 && game.state === 'PLAYING') ctx.translate(random(-game.shake, game.shake), random(-game.shake, game.shake));
    drawChamber();
    if (game.state === 'MENU') drawMenu();
    else {
      drawKilnScene();
      drawHud();
      if (game.state === 'LEVEL_COMPLETE') drawComplete();
      if (game.state === 'GAME_OVER') drawGameOver();
      if (game.state === 'VICTORY') drawVictory();
    }
    ctx.restore();
  }

  function drawChamber() {
    const background = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    background.addColorStop(0, '#281613');
    background.addColorStop(.55, '#3a2019');
    background.addColorStop(1, '#1b1110');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const glow = ctx.createRadialGradient(WIDTH / 2, 370, 20, WIDTH / 2, 370, 500);
    glow.addColorStop(0, 'rgba(224, 96, 42, .20)');
    glow.addColorStop(1, 'rgba(224, 96, 42, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.save();
    ctx.globalAlpha = .56;
    for (let row = 0, y = 0; y < HEIGHT; row += 1, y += 34) {
      const offset = row % 2 ? -42 : 0;
      for (let x = offset; x < WIDTH; x += 84) {
        ctx.fillStyle = row % 2 ? '#522d23' : '#48271f';
        ctx.fillRect(x + 2, y + 2, 80, 31);
        ctx.strokeStyle = 'rgba(14, 9, 8, .45)';
        ctx.strokeRect(x + 2, y + 2, 80, 31);
        ctx.fillStyle = 'rgba(234, 167, 112, .06)';
        ctx.fillRect(x + 5, y + 4, 72, 1);
      }
    }
    ctx.restore();

    ctx.fillStyle = 'rgba(12, 8, 8, .42)';
    ctx.fillRect(0, 68, WIDTH, 42);
    ctx.fillRect(0, 478, WIDTH, 62);
    ctx.strokeStyle = 'rgba(217, 153, 99, .24)';
    ctx.beginPath();
    ctx.moveTo(0, 112); ctx.lineTo(WIDTH, 112);
    ctx.moveTo(0, 478); ctx.lineTo(WIDTH, 478);
    ctx.stroke();
    ctx.fillStyle = 'rgba(226, 178, 127, .23)';
    ctx.font = '9px "DM Mono", monospace';
    ctx.letterSpacing = '3px';
    ctx.textAlign = 'center';
    ctx.fillText('G1244  ·  CERAMIC OBSERVATORY', WIDTH / 2, 97);
    ctx.letterSpacing = '0px';
  }

  function drawKilnScene() {
    if (!game.level) return;
    ctx.fillStyle = 'rgba(12, 8, 8, .24)';
    game.level.tubes.forEach((tube, index) => {
      const divider = index < game.level.tubes.length - 1 ? tube.x + 108 : null;
      if (divider !== null) {
        ctx.fillRect(divider, 126, 2, 338);
        ctx.fillStyle = 'rgba(232, 179, 127, .07)';
        ctx.fillRect(divider + 2, 126, 1, 338);
        ctx.fillStyle = 'rgba(12, 8, 8, .24)';
      }
    });

    game.bubbles.forEach(bubble => {
      ctx.beginPath();
      ctx.strokeStyle = `rgba(243, 224, 192, ${bubble.alpha})`;
      ctx.lineWidth = 1;
      ctx.arc(bubble.x, bubble.y, bubble.radius, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.fillStyle = `rgba(255,255,255,${bubble.alpha * .45})`;
      ctx.arc(bubble.x - bubble.radius * .3, bubble.y - bubble.radius * .3, 1, 0, TAU);
      ctx.fill();
    });
    game.heatPockets.forEach(pocket => {
      const alpha = clamp(pocket.life / pocket.maxLife, 0, 1);
      const glow = ctx.createRadialGradient(pocket.x, pocket.y, 2, pocket.x, pocket.y, 56);
      glow.addColorStop(0, `rgba(255, 139, 62, ${alpha * .27})`);
      glow.addColorStop(1, 'rgba(255, 111, 44, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(pocket.x - 56, pocket.y - 56, 112, 112);
    });
    game.level.tubes.forEach(tube => tube.draw());
    drawHeatShimmer();
    game.cracks.forEach(crack => crack.draw());
    drawWind();
    fogLayer.draw();
    drawSparks();
    drawTutorial();
  }

  function drawTargetIndicator(tube) {
    const x = tube.x + tube.width + 9;
    const y = tube.y + 38;
    const covered = fogCovers(x, y) || (game.levelIndex === 2 && game.gustLeft > 0);
    tube.targetAlpha = lerp(tube.targetAlpha, covered ? .22 : 1, .06);
    ctx.save();
    ctx.globalAlpha = tube.targetAlpha;
    ctx.fillStyle = '#302016';
    ctx.strokeStyle = '#c79a5e';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, 59, 39, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e4bd7d';
    ctx.font = '7px "DM Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('TARGET', x + 29.5, y + 12);
    ctx.fillStyle = tube.locked ? '#a7c398' : '#f1d8a4';
    ctx.font = '11px "DM Mono", monospace';
    ctx.fillText(tube.locked ? `${tube.target} M ✓` : `${tube.target} M`, x + 29.5, y + 28);
    ctx.restore();
  }

  function drawHeatShimmer() {
    const node = getSelectedNode();
    if (!node || node.temp < node.boilTemp - 10 || node.dampened) return;
    const intensity = clamp((node.temp - node.boilTemp + 10) / 30, 0, 1);
    ctx.save();
    ctx.strokeStyle = `rgba(255, 196, 128, ${intensity * .16})`;
    ctx.lineWidth = 2;
    for (let row = 0; row < 4; row += 1) {
      const y = node.center.y - 23 - row * 7;
      ctx.beginPath();
      for (let x = node.center.x - 13; x <= node.center.x + 13; x += 3) {
        const offset = Math.sin(game.globalTime * 12 + x * .35 + row) * 2.4;
        if (x === node.center.x - 13) ctx.moveTo(x, y + offset);
        else ctx.lineTo(x, y + offset);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function fogCovers(x, y) {
    if (!game.level) return false;
    if (game.level.index === 3) return x <= game.fogFront + 26 || x >= game.fogRight - 26;
    return x <= game.fogFront + 15;
  }

  function drawHud() {
    drawIntegrity();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e5cda9';
    ctx.font = '10px "DM Mono", monospace';
    ctx.fillText(`${String(game.levelIndex + 1).padStart(2, '0')}  /  ${game.level.name.toUpperCase()}`, WIDTH / 2, 35);
    ctx.fillStyle = '#b29678';
    const currentTarget = game.level.tubes[game.selected.shaft];
    const currentReading = currentTarget.reading;
    ctx.font = '9px "DM Mono", monospace';
    ctx.fillText(`TARGET  ${currentTarget.target} M     ·     CURRENT  ${currentReading} M`, WIDTH / 2, 53);

    const barX = 790;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#c5a989';
    ctx.font = '8px "DM Mono", monospace';
    ctx.fillText('FOG', barX, 29);
    ctx.fillStyle = '#281a16';
    ctx.fillRect(barX + 30, 21, 91, 8);
    ctx.fillStyle = game.fogPercent > 75 ? '#db6945' : '#bd9871';
    ctx.fillRect(barX + 30, 21, 91 * game.fogPercent / 100, 8);
    ctx.fillStyle = '#e6d3b5';
    ctx.fillText(`${Math.floor(game.fogPercent)}%`, barX + 127, 29);
    drawButton({ x: 854, y: 38, width: 70, height: 23, label: '[R] RESTART' }, game.pointer);

    const node = getSelectedNode();
    if (node) drawThermometer(node);
    if (game.messageTimer > 0) {
      ctx.textAlign = 'center';
      ctx.font = '9px "DM Mono", monospace';
      ctx.fillStyle = 'rgba(244, 216, 177, .9)';
      ctx.fillText(game.message, WIDTH / 2, 466);
    }
    if (game.gustLeft > 0) {
      ctx.textAlign = 'center';
      ctx.fillStyle = `rgba(241, 208, 155, ${.55 + Math.sin(game.globalTime * 16) * .2})`;
      ctx.font = '8px "DM Mono", monospace';
      ctx.fillText('CROSS-DRAFT ACTIVE', WIDTH / 2, 126);
    }
  }

  function drawIntegrity() {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#c5a989';
    ctx.font = '8px "DM Mono", monospace';
    ctx.fillText('CHAMBER INTEGRITY', 28, 29);
    for (let i = 0; i < 3; i += 1) {
      const x = 35 + i * 19;
      ctx.save();
      ctx.translate(x, 47);
      ctx.fillStyle = i < game.integrity ? '#c97950' : '#4a3028';
      ctx.strokeStyle = i < game.integrity ? '#e5b176' : '#745345';
      ctx.beginPath();
      ctx.moveTo(0, -7);
      ctx.lineTo(7, -3);
      ctx.lineTo(6, 5);
      ctx.lineTo(0, 9);
      ctx.lineTo(-6, 5);
      ctx.lineTo(-7, -3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawThermometer(node) {
    const x = 36;
    const y = 430;
    ctx.fillStyle = 'rgba(16, 11, 9, .65)';
    ctx.fillRect(x - 7, y - 33, 134, 30);
    ctx.fillStyle = '#c4a987';
    ctx.textAlign = 'left';
    ctx.font = '8px "DM Mono", monospace';
    ctx.fillText(`BURNER ${node.glaze.toUpperCase()}  ·  ${Math.round(node.temp)}°C`, x, y - 20);
    ctx.fillStyle = '#3a251d';
    ctx.fillRect(x, y - 11, 92, 4);
    const safeStart = 92 * (node.boilTemp - 5.5) / node.maxTemp;
    const safeWidth = 92 * 13.5 / node.maxTemp;
    ctx.fillStyle = 'rgba(190, 161, 98, .5)';
    ctx.fillRect(x + safeStart, y - 12, safeWidth, 6);
    ctx.fillStyle = node.dampened ? '#91a59a' : node.temp > node.boilTemp + 8 ? '#ec6543' : '#f2b66e';
    ctx.fillRect(x, y - 11, 92 * node.temp / node.maxTemp, 4);
    ctx.fillStyle = '#ad9174';
    ctx.textAlign = 'left';
    ctx.font = '7px "DM Mono", monospace';
    ctx.fillText(node.dampened ? 'DAMPENED' : 'S  VENT  ·  SHIFT  DAMPEN', x, y + 2);
  }

  function drawButton(button, pointer) {
    const hovered = pointer.x >= button.x && pointer.x <= button.x + button.width && pointer.y >= button.y && pointer.y <= button.y + button.height;
    ctx.fillStyle = hovered ? 'rgba(204, 139, 84, .25)' : 'rgba(39, 25, 19, .78)';
    ctx.strokeStyle = hovered ? '#e0b47b' : 'rgba(196, 148, 103, .56)';
    ctx.lineWidth = 1;
    ctx.fillRect(button.x, button.y, button.width, button.height);
    ctx.strokeRect(button.x, button.y, button.width, button.height);
    ctx.fillStyle = hovered ? '#ffddb0' : '#d6bd9a';
    ctx.textAlign = 'center';
    ctx.font = '8px "DM Mono", monospace';
    ctx.fillText(button.label, button.x + button.width / 2, button.y + button.height / 2 + 3);
  }

  function drawTutorial() {
    if (game.levelIndex !== 0 || game.levelTime > 13) return;
    ctx.save();
    ctx.fillStyle = 'rgba(17, 12, 10, .78)';
    ctx.strokeStyle = 'rgba(217, 176, 127, .36)';
    ctx.fillRect(605, 374, 243, 55);
    ctx.strokeRect(605, 374, 243, 55);
    ctx.fillStyle = '#e5c9a2';
    ctx.textAlign = 'left';
    ctx.font = '8px "DM Mono", monospace';
    ctx.fillText('HOLD SPACE / LEFT CLICK TO HEAT', 617, 391);
    ctx.fillText('RELEASE IN THE GOLD BOIL WINDOW', 617, 405);
    ctx.fillText('LOCK THE SHAFT READING', 617, 419);
    ctx.restore();
  }

  function drawWind() {
    game.wind.forEach(streak => {
      ctx.strokeStyle = `rgba(239, 209, 171, ${clamp(streak.life, 0, 1) * .45})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(streak.x, streak.y);
      ctx.lineTo(streak.x - 20, streak.y);
      ctx.stroke();
    });
  }

  function drawSparks() {
    game.sparks.forEach(particle => {
      ctx.globalAlpha = clamp(particle.life / particle.maxLife, 0, 1);
      ctx.fillStyle = particle.color;
      ctx.shadowColor = particle.color;
      ctx.shadowBlur = 8;
      ctx.fillRect(particle.x, particle.y, 2, 2);
    });
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
  }

  function drawMenu() {
    ctx.fillStyle = 'rgba(12, 8, 7, .66)';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#d89162';
    ctx.font = '10px "DM Mono", monospace';
    ctx.letterSpacing = '5px';
    ctx.fillText('KILN OBSERVATORY  ·  FIELD MANUAL 1244', WIDTH / 2, 131);
    ctx.letterSpacing = '0px';
    ctx.fillStyle = '#f1dfc2';
    ctx.font = 'bold 43px "Playfair Display", Georgia, serif';
    ctx.fillText('Ceramic Hypsometer', WIDTH / 2, 192);
    ctx.fillStyle = '#c3a887';
    ctx.font = '10px "DM Mono", monospace';
    ctx.fillText('BOIL · CALIBRATE · SURVIVE THE FOG', WIDTH / 2, 221);
    ctx.fillStyle = '#aa9277';
    ctx.font = '9px "DM Mono", monospace';
    ctx.fillText('SELECT A FIRING', WIDTH / 2, 285);

    LEVELS.forEach((level, index) => {
      const x = 296 + index * 94;
      const button = { x, y: 301, width: 76, height: 49, label: `0${index + 1}` };
      const hovered = game.pointer.x >= x && game.pointer.x <= x + 76 && game.pointer.y >= 301 && game.pointer.y <= 350;
      ctx.fillStyle = game.selectedLevel === index ? 'rgba(197, 116, 68, .33)' : hovered ? 'rgba(170, 116, 76, .2)' : 'rgba(40, 27, 21, .85)';
      ctx.strokeStyle = game.selectedLevel === index ? '#e5b778' : '#795941';
      ctx.fillRect(x, 301, 76, 49);
      ctx.strokeRect(x, 301, 76, 49);
      ctx.fillStyle = '#f1d8ad';
      ctx.font = '17px "DM Mono", monospace';
      ctx.fillText(`0${index + 1}`, x + 38, 324);
      ctx.fillStyle = '#b99b78';
      ctx.font = '7px "DM Mono", monospace';
      ctx.fillText(level.name.toUpperCase(), x + 38, 340);
    });

    ctx.fillStyle = '#f0d7b2';
    ctx.font = '10px "DM Mono", monospace';
    ctx.fillText('PRESS ENTER TO ENTER THE KILN', WIDTH / 2, 394);
    ctx.fillStyle = '#a98e71';
    ctx.font = '8px "DM Mono", monospace';
    ctx.fillText('ARROWS SELECT  ·  SPACE HEATS  ·  S VENTS  ·  SHIFT DAMPENS', WIDTH / 2, 417);
    ctx.fillText('Aim for the gold temperature band, then let go to lock a reading.', WIDTH / 2, 434);

    ctx.fillStyle = 'rgba(215, 187, 150, .85)';
    ctx.font = 'italic 9px Georgia, serif';
    ctx.fillText('“The liquid climbs as the water nears its boil. Trust the column.”', WIDTH / 2, 478);
  }

  function drawComplete() {
    drawOverlay();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#efc983';
    ctx.font = '10px "DM Mono", monospace';
    ctx.fillText('ALL SHAFTS CALIBRATED', WIDTH / 2, 211);
    ctx.fillStyle = '#f3dfc1';
    ctx.font = 'bold 35px "Playfair Display", Georgia, serif';
    ctx.fillText(game.levelIndex === 3 ? 'The Kiln Is Quiet' : 'Firing Complete', WIDTH / 2, 264);
    ctx.fillStyle = '#c0a789';
    ctx.font = '10px "DM Mono", monospace';
    ctx.fillText(`CALIBRATION TIME  ${formatTime(game.levelTime)}     ·     FOG  ${Math.floor(game.fogPercent)}%`, WIDTH / 2, 295);
    ctx.fillText(game.levelIndex < LEVELS.length - 1 ? 'PRESS ENTER FOR THE NEXT FIRING' : 'PRESS ENTER TO CLAIM YOUR MASTERY', WIDTH / 2, 342);
  }

  function drawGameOver() {
    drawOverlay();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e9805a';
    ctx.font = '10px "DM Mono", monospace';
    ctx.fillText('FIRING LOST', WIDTH / 2, 204);
    ctx.fillStyle = '#f3dfc1';
    ctx.font = 'bold 35px "Playfair Display", Georgia, serif';
    ctx.fillText('The Kiln Went Dark', WIDTH / 2, 256);
    ctx.fillStyle = '#c0a789';
    ctx.font = '10px "DM Mono", monospace';
    ctx.fillText(game.damageReason, WIDTH / 2, 286);
    ctx.fillText(`TIME  ${formatTime(game.levelTime)}     ·     CALIBRATED  ${game.level.tubes.filter(tube => tube.locked).length}/${game.level.tubes.length}`, WIDTH / 2, 311);
    ctx.fillText('PRESS R TO FIRE AGAIN  ·  ENTER FOR LEVEL SELECT', WIDTH / 2, 351);
  }

  function drawVictory() {
    drawOverlay();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e9c17b';
    ctx.font = '10px "DM Mono", monospace';
    ctx.fillText('OBSERVATORY MASTER', WIDTH / 2, 202);
    ctx.fillStyle = '#f3dfc1';
    ctx.font = 'bold 39px "Playfair Display", Georgia, serif';
    ctx.fillText('The Measure Holds', WIDTH / 2, 258);
    ctx.fillStyle = '#c0a789';
    ctx.font = '10px "DM Mono", monospace';
    ctx.fillText(`TOTAL CALIBRATION TIME  ${formatTime(game.totalTime)}`, WIDTH / 2, 294);
    ctx.fillText('PRESS R TO BEGIN AGAIN  ·  ENTER FOR LEVEL SELECT', WIDTH / 2, 344);
  }

  function drawOverlay() {
    ctx.fillStyle = 'rgba(12, 8, 7, .82)';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.strokeStyle = 'rgba(213, 166, 112, .35)';
    ctx.strokeRect(176, 151, 608, 245);
  }

  function formatTime(seconds) {
    const whole = Math.max(0, Math.floor(seconds));
    return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
  }

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(WIDTH * dpr);
    canvas.height = Math.round(HEIGHT * dpr);
    render();
  }

  function pointerPosition(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * WIDTH / rect.width, y: (event.clientY - rect.top) * HEIGHT / rect.height };
  }

  function selectNodeAt(x, y) {
    let closest = null;
    let distance = Infinity;
    game.level.tubes.forEach((tube, shaft) => tube.nodes.forEach((node, nodeIndex) => {
      const dx = node.center.x - x;
      const dy = node.center.y - y;
      const nextDistance = Math.hypot(dx, dy);
      if (nextDistance < 25 && nextDistance < distance) {
        distance = nextDistance;
        closest = { shaft, node: nodeIndex };
      }
    }));
    if (closest) game.selected = closest;
    return closest;
  }

  function onPointerDown(event) {
    const pointer = pointerPosition(event);
    game.pointer = pointer;
    audio.unlock();
    if (event.button === 2) {
      if (game.state === 'PLAYING') {
        selectNodeAt(pointer.x, pointer.y);
        toggleDampening();
      }
      event.preventDefault();
      return;
    }

    if (game.state === 'MENU') {
      for (let index = 0; index < LEVELS.length; index += 1) {
        const x = 296 + index * 94;
        if (pointer.x >= x && pointer.x <= x + 76 && pointer.y >= 301 && pointer.y <= 350) {
          game.selectedLevel = index;
          return;
        }
      }
      if (pointer.y > 360) startLevel(game.selectedLevel);
      return;
    }
    if (game.state === 'LEVEL_COMPLETE') {
      advanceLevel();
      return;
    }
    if (game.state === 'GAME_OVER' || game.state === 'VICTORY') {
      if (game.state === 'VICTORY') game.state = 'MENU';
      else if (pointer.y > 325) game.state = 'MENU';
      else startLevel(game.levelIndex);
      return;
    }
    if (pointer.x >= 854 && pointer.x <= 924 && pointer.y >= 38 && pointer.y <= 61) {
      startLevel(game.levelIndex);
      return;
    }
    const selected = selectNodeAt(pointer.x, pointer.y);
    if (selected) {
      const node = getSelectedNode();
      if (!node.dampened && !node.tube.locked) {
        game.pointerHeld = true;
        game.held = true;
      }
    }
  }

  function onPointerMove(event) {
    game.pointer = pointerPosition(event);
  }

  function onPointerUp() {
    if (game.pointerHeld) {
      game.pointerHeld = false;
      releaseHeat();
    }
  }

  function advanceLevel() {
    if (game.levelIndex < LEVELS.length - 1) startLevel(game.levelIndex + 1);
    else {
      game.state = 'VICTORY';
      audio.reset();
    }
  }

  function onKeyDown(event) {
    const key = event.key.toLowerCase();
    if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) event.preventDefault();
    if (key === 'r') {
      if (game.state === 'MENU') startLevel(game.selectedLevel);
      else startLevel(game.levelIndex);
      return;
    }
    if (key === 'enter') {
      if (game.state === 'MENU') startLevel(game.selectedLevel);
      else if (game.state === 'LEVEL_COMPLETE') advanceLevel();
      else if (game.state === 'GAME_OVER' || game.state === 'VICTORY') game.state = 'MENU';
      return;
    }
    if (game.state !== 'PLAYING') return;
    if (key === ' ' && !event.repeat) {
      audio.unlock();
      game.held = true;
    } else if (key === 's' || key === 'arrowdown') {
      vent();
    } else if (key === 'shift') {
      toggleDampening();
    } else if (key === 'arrowleft') {
      game.selected.shaft = (game.selected.shaft - 1 + game.level.tubes.length) % game.level.tubes.length;
      game.selected.node = Math.min(game.selected.node, game.level.tubes[game.selected.shaft].nodes.length - 1);
    } else if (key === 'arrowright') {
      game.selected.shaft = (game.selected.shaft + 1) % game.level.tubes.length;
      game.selected.node = Math.min(game.selected.node, game.level.tubes[game.selected.shaft].nodes.length - 1);
    } else if (key === 'arrowup') {
      const count = game.level.tubes[game.selected.shaft].nodes.length;
      game.selected.node = (game.selected.node - 1 + count) % count;
    }
  }

  function onKeyUp(event) {
    if (event.key === ' ') releaseHeat();
  }

  function frame(timestamp) {
    const dt = game.lastFrame ? Math.min((timestamp - game.lastFrame) / 1000, .05) : 0;
    game.lastFrame = timestamp;
    update(dt);
    render();
    requestAnimationFrame(frame);
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('contextmenu', event => event.preventDefault());
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', () => {
    if (game.held) releaseHeat();
    game.pointerHeld = false;
    audio.reset();
  });
  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();
  requestAnimationFrame(frame);
})();
