'use strict';

(() => {
  // Canvas and responsive rendering
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const statusText = document.getElementById('game-status');
  const W = 960;
  const H = 540;
  const states = Object.freeze({
    MENU: 'MENU',
    PLAYING: 'PLAYING',
    LEVEL_COMPLETE: 'LEVEL_COMPLETE',
    GAME_OVER: 'GAME_OVER',
    VICTORY: 'VICTORY'
  });

  let pixelRatio = 1;
  let viewScale = 1;
  let viewX = 0;
  let viewY = 0;
  let previousTime = 0;
  let state = states.MENU;
  let selectedLevel = 0;
  let activeLevel = 0;
  let integrity = 3;
  let fogProgress = 0;
  let obscurationPercent = 0;
  let fogRelief = 0;
  let crossDraftTimer = 0;
  let crossDraft = 0;
  let crackTimer = 0;
  let crackWarning = null;
  let screenShake = 0;
  let timeInLevel = 0;
  let totalCalibrationTime = 0;
  let score = 0;
  let lastAward = 0;
  let combo = 0;
  let bestScore = 0;
  let levelStartScore = 0;
  let gameOverReason = '';
  let heatHeld = false;
  let pointerHeld = false;
  let pointer = { x: -1, y: -1 };
  let selected = { shaft: 0, node: 0 };
  let sequence = [];
  let sequenceIndex = 0;
  let tubes = [];
  let cracks = [];
  let sparks = [];
  let steamParticles = [];
  let heatPockets = [];
  let fogWisps = [];
  let audio = null;

  const LEVELS = [
    {
      name: 'THE FIRING PIT',
      subtitle: 'A gentle introduction to the instrument.',
      shafts: 2, nodesPerShaft: 1, fogSpeed: 0.008, crossDraftFrequency: 0,
      crackRate: 0, glaze: 'cobalt', special: 'Learn the boil. Lock each reading in order.',
      targets: [150, 300]
    },
    {
      name: 'STRESS FRACTURES',
      subtitle: 'The old brickwork is beginning to move.',
      shafts: 3, nodesPerShaft: 2, fogSpeed: 0.012, crossDraftFrequency: 18,
      crackRate: 0.12, glaze: 'ochre', special: 'Watch the fractures. Dampening protects a hot tube.',
      targets: [100, 200, 300, 400, 500, 600]
    },
    {
      name: 'CROSS-DRAFT & VISCOSITY',
      subtitle: 'Two glazes, one very restless kiln.',
      shafts: 4, nodesPerShaft: 2, fogSpeed: 0.016, crossDraftFrequency: 12,
      crackRate: 0.22, glaze: 'mixed', special: 'Cobalt runs hot. Ochre holds its heat.',
      targets: [100, 200, 300, 400, 500, 600, 700, 800]
    },
    {
      name: 'THE MASTER KILN',
      subtitle: 'Five shafts. One final, exacting calibration.',
      shafts: 5, nodesPerShaft: 2, fogSpeed: 0.011, crossDraftFrequency: 9,
      crackRate: 0.17, glaze: 'mixed', special: 'Read ascending. Both fog banks converge.',
      targets: [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000],
      strictOrder: true, heatPockets: true
    }
  ];

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const random = (min, max) => min + Math.random() * (max - min);
  const lerp = (a, b, amount) => a + (b - a) * amount;

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(rect.width * pixelRatio));
    canvas.height = Math.max(1, Math.round(rect.height * pixelRatio));
    viewScale = Math.min(canvas.width / W, canvas.height / H);
    viewX = (canvas.width - W * viewScale) / 2;
    viewY = (canvas.height - H * viewScale) / 2;
  }

  function beginFrame() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(viewScale, 0, 0, viewScale, viewX, viewY);
  }

  function roundedRect(x, y, width, height, radius) {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
  }

  function panel(x, y, width, height, fill, stroke) {
    roundedRect(x, y, width, height, 5);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  function text(value, x, y, size, color, options) {
    const opts = options || {};
    ctx.save();
    ctx.font = `${opts.weight || 500} ${size}px ${opts.font || "'DM Sans', 'Segoe UI', sans-serif"}`;
    ctx.fillStyle = color;
    ctx.textAlign = opts.align || 'left';
    ctx.textBaseline = opts.baseline || 'alphabetic';
    if (opts.spacing) ctx.letterSpacing = `${opts.spacing}px`;
    if (opts.shadow) {
      ctx.shadowColor = opts.shadow;
      ctx.shadowBlur = opts.blur || 8;
    }
    ctx.fillText(value, x, y);
    ctx.restore();
  }

  // Instrument model
  class BurnerNode {
    constructor(shaftIndex, nodeIndex, glaze, target) {
      this.shaftIndex = shaftIndex;
      this.nodeIndex = nodeIndex;
      this.glaze = glaze;
      this.target = target;
      this.boilTemp = clamp(74 - target * 0.005, 67, 74) + random(-0.75, 0.75);
      this.maxTemp = 104;
      this.temp = 20;
      this.pressure = 0;
      this.locked = false;
      this.dampened = false;
      this.heatGrace = 0;
      this.bubbleTimer = 0;
      this.bubbles = [];
      this.ventTimer = 0;
    }
  }

  class HypsometerTube {
    constructor(index, nodes) {
      this.index = index;
      this.nodes = nodes;
      this.elevation = 0;
      this.pressurized = false;
      this.cracked = false;
    }
  }

  function initializeAudio() {
    if (audio || !window.AudioContext) return;
    const AudioCtor = window.AudioContext;
    const context = new AudioCtor();
    const buffer = context.createBuffer(1, context.sampleRate * 0.35, context.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < channel.length; i += 1) channel[i] = Math.random() * 2 - 1;
    audio = { context, noise: buffer };
  }

  function playTone(frequency, duration, type, volume, endFrequency) {
    if (!audio) return;
    const oscillator = audio.context.createOscillator();
    const gain = audio.context.createGain();
    oscillator.type = type || 'sine';
    oscillator.frequency.setValueAtTime(frequency, audio.context.currentTime);
    if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(endFrequency, audio.context.currentTime + duration);
    gain.gain.setValueAtTime(volume || 0.035, audio.context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.context.currentTime + duration);
    oscillator.connect(gain);
    gain.connect(audio.context.destination);
    oscillator.start();
    oscillator.stop(audio.context.currentTime + duration);
  }

  function playSteam() {
    if (!audio) return;
    const source = audio.context.createBufferSource();
    const filter = audio.context.createBiquadFilter();
    const gain = audio.context.createGain();
    source.buffer = audio.noise;
    filter.type = 'lowpass';
    filter.frequency.value = 1400;
    gain.gain.setValueAtTime(0.09, audio.context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.context.currentTime + 0.28);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(audio.context.destination);
    source.start();
    source.stop(audio.context.currentTime + 0.3);
  }

  function playBubble(temp) {
    if (!audio) return;
    const oscillator = audio.context.createOscillator();
    const filter = audio.context.createBiquadFilter();
    const gain = audio.context.createGain();
    const duration = 0.18;
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(115 + temp * 0.8, audio.context.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(70, audio.context.currentTime + duration);
    filter.type = 'lowpass';
    filter.frequency.value = 420 + temp * 5;
    gain.gain.setValueAtTime(0.004 + temp / 14000, audio.context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.context.currentTime + duration);
    oscillator.connect(filter);
    filter.connect(gain);
    gain.connect(audio.context.destination);
    oscillator.start();
    oscillator.stop(audio.context.currentTime + duration);
  }

  function playClink() {
    playTone(1040, 0.23, 'triangle', 0.055, 570);
    playTone(1580, 0.11, 'sine', 0.022, 880);
  }

  function playShatter() {
    playSteam();
    playTone(460, 0.5, 'sawtooth', 0.045, 90);
    playTone(1950, 0.16, 'triangle', 0.025, 340);
  }

  function nodeAt(shaftIndex, nodeIndex) {
    return tubes[shaftIndex] && tubes[shaftIndex].nodes[nodeIndex];
  }

  function currentNode() {
    return nodeAt(selected.shaft, selected.node);
  }

  function activeTarget() {
    return sequence[sequenceIndex] || null;
  }

  function nodeIsActive(node) {
    const target = activeTarget();
    return !!target && node.shaftIndex === target.shaft && node.nodeIndex === target.node;
  }

  function currentGlaze(level, shaftIndex, nodeIndex) {
    if (level.glaze === 'cobalt') return 'cobalt';
    if (level.glaze === 'ochre') return 'ochre';
    return (shaftIndex + nodeIndex) % 2 === 0 ? 'cobalt' : 'ochre';
  }

  function resetLevel(index) {
    if (state !== states.LEVEL_COMPLETE) {
      totalCalibrationTime = 0;
      score = 0;
      combo = 0;
    }
    levelStartScore = score;
    activeLevel = clamp(index, 0, LEVELS.length - 1);
    selectedLevel = activeLevel;
    const storedScore = Number(window.localStorage.getItem(`g1244-best-score-${activeLevel}`));
    bestScore = Number.isFinite(storedScore) ? Math.max(0, storedScore) : 0;
    const level = LEVELS[activeLevel];
    integrity = 3;
    fogProgress = 0;
    obscurationPercent = 0;
    fogRelief = 0;
    crossDraftTimer = level.crossDraftFrequency ? random(3, level.crossDraftFrequency) : 0;
    crossDraft = 0;
    crackTimer = level.crackRate ? random(2, 5) : 0;
    crackWarning = null;
    screenShake = 0;
    timeInLevel = 0;
    gameOverReason = '';
    heatHeld = false;
    pointerHeld = false;
    sequence = [];
    sequenceIndex = 0;
    cracks = [];
    sparks = [];
    steamParticles = [];
    heatPockets = [];
    fogWisps = Array.from({ length: 10 }, (_, i) => ({
      x: (i * 117) % 1100 - 70,
      y: random(155, 415),
      phase: random(0, Math.PI * 2),
      width: random(75, 170),
      speed: random(5, 16)
    }));

    tubes = Array.from({ length: level.shafts }, (_, shaftIndex) => {
      const nodes = Array.from({ length: level.nodesPerShaft }, (_, nodeIndex) => {
        const order = shaftIndex * level.nodesPerShaft + nodeIndex;
        const target = level.targets[order] || 150 + order * 100;
        const node = new BurnerNode(shaftIndex, nodeIndex, currentGlaze(level, shaftIndex, nodeIndex), target);
        sequence.push({ shaft: shaftIndex, node: nodeIndex });
        return node;
      });
      return new HypsometerTube(shaftIndex, nodes);
    });
    selected = { shaft: 0, node: 0 };
    state = states.PLAYING;
    initializeAudio();
    if (audio && audio.context.state === 'suspended') audio.context.resume();
    statusText.textContent = `${level.name}. ${level.special} Arrow keys select burners. Hold Space to heat; release in the boiling window to lock.`;
  }

  function setSelected(shaftIndex, nodeIndex) {
    selected.shaft = (shaftIndex + tubes.length) % tubes.length;
    selected.node = (nodeIndex + tubes[selected.shaft].nodes.length) % tubes[selected.shaft].nodes.length;
  }

  function selectedNext(direction) {
    const flattened = [];
    tubes.forEach((tube, shaftIndex) => tube.nodes.forEach((node, nodeIndex) => {
      flattened.push({ shaft: shaftIndex, node: nodeIndex });
    }));
    const index = flattened.findIndex(item => item.shaft === selected.shaft && item.node === selected.node);
    const next = flattened[(index + direction + flattened.length) % flattened.length];
    selected = { shaft: next.shaft, node: next.node };
  }

  function startHeating() {
    if (state !== states.PLAYING) return;
    const node = currentNode();
    if (!node || node.locked || node.dampened) return;
    heatHeld = true;
  }

  function releaseHeating() {
    if (!heatHeld) return;
    heatHeld = false;
    const node = currentNode();
    if (!node || node.locked) return;
    const inWindow = node.temp >= node.boilTemp - 2 && node.temp <= node.boilTemp + 9;
    if (inWindow || node.heatGrace > 0) lockReading(node);
    else combo = 0;
  }

  function lockReading(node) {
    if (node.locked || !nodeIsActive(node)) return;
    const temperatureError = Math.abs(node.temp - node.boilTemp);
    fogRelief = Math.max(fogRelief, 2.5);
    node.locked = true;
    node.pressure = 1;
    node.temp = node.boilTemp;
    node.dampened = false;
    node.heatGrace = 0;
    if (tubes[node.shaftIndex].nodes.every(item => item.locked)) tubes[node.shaftIndex].cracked = false;
    combo += 1;
    const multiplier = Math.min(5, 1 + Math.floor((combo - 1) / 2));
    lastAward = (temperatureError < 1 ? 150 : temperatureError < 3 ? 100 : 75) * multiplier;
    score += lastAward;
    tubes[node.shaftIndex].elevation = node.target;
    tubes[node.shaftIndex].pressurized = false;
    playClink();
    for (let i = 0; i < 8; i += 1) {
      sparks.push({
        x: tubeX(node.shaftIndex),
        y: 350 + node.nodeIndex * 12,
        vx: random(-45, 45),
        vy: random(-85, -18),
        life: random(0.25, 0.65),
        maxLife: 0.65,
        color: '#ffc16e'
      });
    }
    sequenceIndex += 1;
    const next = activeTarget();
    if (next) selected = { shaft: next.shaft, node: next.node };
    else {
      if (score > bestScore) {
        bestScore = score;
        window.localStorage.setItem(`g1244-best-score-${activeLevel}`, String(bestScore));
      }
      state = activeLevel === LEVELS.length - 1 ? states.VICTORY : states.LEVEL_COMPLETE;
      releaseAllInput();
      statusText.textContent = state === states.VICTORY ? 'All four kilns calibrated. Victory.' : 'Calibration complete. Press Enter for the next kiln.';
    }
  }

  function releaseAllInput() {
    heatHeld = false;
    pointerHeld = false;
  }

  function ventNode(node) {
    if (!node || node.locked || node.ventTimer > 0) return;
    heatPockets = heatPockets.filter(pocket => Math.abs(pocket.x - tubeX(node.shaftIndex)) > 95);
    for (let i = 0; i < 12; i += 1) {
      steamParticles.push({
        x: tubeX(node.shaftIndex) + random(-10, 10),
        y: 385,
        vx: random(-18, 18),
        vy: random(-38, -18),
        life: random(0.45, 0.9),
        maxLife: 0.9,
        size: random(4, 9)
      });
    }
    node.temp = Math.max(20, node.temp - 28);
    node.pressure = Math.max(0, node.pressure - 0.45);
    node.heatGrace = 0;
    node.ventTimer = 0.65;
    node.dampened = false;
    tubes[node.shaftIndex].pressurized = false;
    playSteam();
  }

  function dampenNode(node) {
    if (!node || node.locked) return;
    node.temp = 20;
    node.pressure = 0;
    node.heatGrace = 0;
    node.dampened = true;
    node.ventTimer = 0.35;
    tubes[node.shaftIndex].pressurized = false;
    releaseAllInput();
    playTone(390, 0.12, 'triangle', 0.025, 250);
  }

  function damageChamber(reason, shaftIndex) {
    integrity = Math.max(0, integrity - 1);
    screenShake = 0.5;
    playShatter();
    const tube = resetShaftProgress(shaftIndex);
    const centerX = tubeX(shaftIndex);
    for (let i = 0; i < 20; i += 1) {
      sparks.push({
        x: centerX + random(-30, 30),
        y: random(220, 395),
        vx: random(-100, 100),
        vy: random(-110, 50),
        life: random(0.3, 0.9),
        maxLife: 0.9,
        color: i % 2 ? '#f08c44' : '#ffe0a2'
      });
    }
    if (integrity <= 0) {
      state = states.GAME_OVER;
      gameOverReason = 'THE CHAMBER INTEGRITY SHATTERED';
      releaseAllInput();
      statusText.textContent = `Game over: ${gameOverReason}. Press R to restart.`;
    }
    return reason;
  }

  function resetShaftProgress(shaftIndex) {
    const tube = tubes[shaftIndex];
    if (!tube) return null;
    tube.cracked = true;
    tube.elevation = 0;
    tube.pressurized = false;
    tube.nodes.forEach(node => {
      node.temp = 20;
      node.pressure = 0;
      node.heatGrace = 0;
      node.dampened = false;
      node.bubbles.length = 0;
      node.locked = false;
    });
    sequenceIndex = Math.min(sequenceIndex, shaftIndex * tube.nodes.length);
    if (sequence[sequenceIndex]) {
      selected = { shaft: sequence[sequenceIndex].shaft, node: sequence[sequenceIndex].node };
    }
    releaseAllInput();
    return tube;
  }

  function tubeX(index) {
    const level = LEVELS[activeLevel];
    const left = 130;
    const right = 830;
    const spacing = level.shafts === 1 ? 0 : (right - left) / (level.shafts - 1);
    return level.shafts === 1 ? 480 : left + spacing * index;
  }

  // Kiln environment and thermal hazards
  function spawnCrack(warning) {
    const x = warning ? warning.x : random(80, 880);
    const y = warning ? warning.y : random(155, 370);
    const direction = Math.random() < 0.5 ? -1 : 1;
    const points = [{ x, y }];
    let px = x;
    let py = y;
    const count = Math.floor(random(5, 9));
    for (let i = 0; i < count; i += 1) {
      px += random(8, 24) * direction;
      py -= random(9, 22);
      points.push({ x: px, y: py });
    }
    cracks.push({ points, life: 0, duration: random(4, 7), hit: new Set(), width: random(1.2, 2.4) });
  }

  function crackIntersectsTube(crack, shaftIndex) {
    const x = tubeX(shaftIndex);
    const segmentCount = Math.floor((crack.points.length - 1) * clamp(crack.life / 0.8, 0, 1));
    for (let i = 0; i < segmentCount; i += 1) {
      if (segmentIntersectsRect(crack.points[i], crack.points[i + 1], x - 35, 145, x + 35, 405)) return true;
    }
    return false;
  }

  function segmentIntersectsRect(start, end, left, top, right, bottom) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    let minT = 0;
    let maxT = 1;
    const p = [-dx, dx, -dy, dy];
    const q = [start.x - left, right - start.x, start.y - top, bottom - start.y];
    for (let i = 0; i < 4; i += 1) {
      if (p[i] === 0) {
        if (q[i] < 0) return false;
      } else {
        const ratio = q[i] / p[i];
        if (p[i] < 0) minT = Math.max(minT, ratio);
        else maxT = Math.min(maxT, ratio);
        if (minT > maxT) return false;
      }
    }
    return true;
  }

  function updateFog(dt, level) {
    const reliefActive = fogRelief > 0;
    fogRelief = Math.max(0, fogRelief - dt);
    const baseSpeed = level.fogSpeed * (reliefActive ? 0.35 : 1);
    if (level.crossDraftFrequency) {
      crossDraftTimer -= dt;
      if (crossDraftTimer <= 0) {
        crossDraft = random(0.035, 0.065);
        crossDraftTimer = random(level.crossDraftFrequency * 0.75, level.crossDraftFrequency * 1.25);
        playTone(115, 0.42, 'sine', 0.015, 74);
      }
      if (crossDraft > 0) crossDraft = Math.max(0, crossDraft - dt * 0.045);
    }
    fogProgress = clamp(fogProgress + (baseSpeed + crossDraft) * dt, 0, 1);
    const dual = !!level.strictOrder;
    obscurationPercent = Math.min(100, Math.round(fogProgress * (dual ? 112 : 100)));
    if (fogProgress >= 1) {
      state = states.GAME_OVER;
      gameOverReason = 'THE FOG CONSUMED THE TARGETS';
      releaseAllInput();
      statusText.textContent = `Game over: ${gameOverReason}. Press R to restart.`;
    }
    fogWisps.forEach(wisp => {
      wisp.x += (wisp.speed + crossDraft * 550) * dt;
      wisp.phase += dt * 0.55;
      if (wisp.x - wisp.width > 1000) {
        wisp.x = -wisp.width;
        wisp.y = random(155, 415);
      }
    });
  }

  function updateNode(node, dt) {
    node.ventTimer = Math.max(0, node.ventTimer - dt);
    if (node.locked) return;

    const active = nodeIsActive(node);
    const heating = heatHeld && active && !node.dampened;
    let heatRate = 17;
    let coolRate = 7;
    if (node.glaze === 'cobalt') {
      heatRate *= 1.5;
      coolRate *= 1.5;
    } else {
      heatRate *= 0.72;
      coolRate *= 0.58;
    }
    if (tubes[node.shaftIndex].cracked) {
      heatRate *= 0.8;
      coolRate *= 1.5;
    }

    if (heating) {
      node.temp += heatRate * dt;
      node.dampened = false;
    } else {
      node.temp -= coolRate * dt;
    }
    node.temp = clamp(node.temp, 20, node.maxTemp + 4);
    node.pressure = clamp((node.temp - 25) / (node.boilTemp - 25), 0, 1.35);
    if (node.temp >= node.boilTemp - 3 && node.temp <= node.boilTemp + 10) node.heatGrace = 0.55;
    else node.heatGrace = Math.max(0, node.heatGrace - dt);

    const level = LEVELS[activeLevel];
    if (level.heatPockets) {
      heatPockets.forEach(pocket => {
        if (pocket.life > 0 && Math.abs(tubeX(node.shaftIndex) - pocket.x) < 70 && Math.abs(358 - pocket.y) < 90) {
          node.temp += 4 * dt;
        }
      });
    }

    if (node.temp >= node.maxTemp) {
      damageChamber('overheat', node.shaftIndex);
      node.temp = 20;
      node.pressure = 0;
      node.dampened = false;
      releaseAllInput();
      return;
    }

    if (node.temp > node.boilTemp - 10) {
      node.bubbleTimer -= dt;
      if (node.bubbleTimer <= 0) {
        node.bubbleTimer = random(0.1, 0.28);
        node.bubbles.push({
          x: random(-9, 9),
          y: 0,
          radius: random(1.5, 3.2),
          speed: random(25, 48) + Math.max(0, node.temp - node.boilTemp) * 2
        });
        if (active && node.temp >= node.boilTemp - 4) playBubble(node.temp);
      }
    }
    node.bubbles.forEach(bubble => {
      bubble.y -= bubble.speed * dt;
      bubble.radius += dt * 0.5;
    });
    node.bubbles = node.bubbles.filter(bubble => bubble.y > -220);
  }

  function updateCracks(dt, level) {
    if (level.crackRate) {
      crackTimer -= dt;
      if (!crackWarning && crackTimer <= 1.2) {
        crackWarning = { x: random(80, 880), y: random(180, 370) };
      }
      if (crackTimer <= 0) {
        spawnCrack(crackWarning);
        crackWarning = null;
        crackTimer = random(1 / (level.crackRate * 1.55), 1 / (level.crackRate * 0.72));
      }
    }
    cracks.forEach(crack => {
      crack.life += dt;
      if (crack.life > crack.duration * 0.65) return;
      tubes.forEach((tube, shaftIndex) => {
        if (crack.hit.has(shaftIndex) || !crackIntersectsTube(crack, shaftIndex)) return;
        const vulnerable = tube.nodes.some(node => !node.locked && !node.dampened && node.pressure >= 0.45);
        if (!vulnerable) return;
        crack.hit.add(shaftIndex);
        playSteam();
        resetShaftProgress(shaftIndex);
        screenShake = Math.max(screenShake, 0.2);
        if (level.heatPockets) heatPockets.push({ x: tubeX(shaftIndex), y: 320, life: 4 });
        for (let i = 0; i < 12; i += 1) {
          sparks.push({
            x: tubeX(shaftIndex) + random(-20, 20), y: random(225, 380),
            vx: random(-70, 70), vy: random(-100, 20), life: 0.55, maxLife: 0.55, color: '#ffb858'
          });
        }
      });
    });
    cracks = cracks.filter(crack => crack.life < crack.duration);
    heatPockets.forEach(pocket => { pocket.life -= dt; });
    heatPockets = heatPockets.filter(pocket => pocket.life > 0);
  }

  function update(dt) {
    if (state !== states.PLAYING) return;
    const level = LEVELS[activeLevel];
    timeInLevel += dt;
    totalCalibrationTime += dt;
    updateFog(dt, level);
    tubes.forEach(tube => {
      tube.nodes.forEach(node => updateNode(node, dt));
      tube.pressurized = tube.nodes.some(node => !node.locked && node.temp > 42 && !node.dampened);
    });
    updateCracks(dt, level);
    sparks.forEach(spark => {
      spark.life -= dt;
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      spark.vy += 90 * dt;
    });
    sparks = sparks.filter(spark => spark.life > 0);
    steamParticles.forEach(particle => {
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.size += dt * 5;
    });
    steamParticles = steamParticles.filter(particle => particle.life > 0);
    screenShake = Math.max(0, screenShake - dt);
  }

  // Procedural kiln rendering
  function drawBackground(time) {
    const gradient = ctx.createLinearGradient(0, 70, 0, 455);
    gradient.addColorStop(0, '#2b1915');
    gradient.addColorStop(0.54, '#42241c');
    gradient.addColorStop(1, '#281613');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 62, W, 395);

    const glow = ctx.createRadialGradient(490, 360, 20, 490, 360, 500);
    glow.addColorStop(0, 'rgba(230, 114, 55, .19)');
    glow.addColorStop(0.55, 'rgba(170, 72, 39, .07)');
    glow.addColorStop(1, 'rgba(0, 0, 0, .13)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 62, W, 395);

    for (let row = 0; row < 9; row += 1) {
      const y = 76 + row * 43;
      const offset = row % 2 ? -31 : 0;
      for (let x = offset - 80; x < W; x += 94) {
        ctx.strokeStyle = 'rgba(17, 9, 8, .26)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y, 92, 42);
        ctx.strokeStyle = 'rgba(210, 148, 105, .055)';
        ctx.strokeRect(x + 1, y + 1, 90, 40);
        if ((row * 7 + Math.round((x + 80) / 94)) % 5 === 0) {
          ctx.fillStyle = 'rgba(236, 153, 94, .08)';
          ctx.fillRect(x + 14, y + 11, 2, 2);
          ctx.fillRect(x + 69, y + 29, 1, 1);
        }
      }
    }

    ctx.fillStyle = '#211310';
    ctx.fillRect(0, 62, W, 31);
    ctx.fillStyle = 'rgba(231, 173, 125, .12)';
    ctx.fillRect(0, 92, W, 1);
    const level = LEVELS[activeLevel];
    const shafts = level ? level.shafts : 4;
    for (let i = 0; i < shafts + 1; i += 1) {
      const x = i === 0 ? 54 : i === shafts ? 906 : (tubeX(i - 1) + tubeX(i)) / 2;
      const div = ctx.createLinearGradient(x - 3, 0, x + 3, 0);
      div.addColorStop(0, 'rgba(15, 9, 8, .48)');
      div.addColorStop(0.5, 'rgba(202, 132, 89, .14)');
      div.addColorStop(1, 'rgba(15, 9, 8, .4)');
      ctx.fillStyle = div;
      ctx.fillRect(x - 3, 105, 6, 330);
    }

    ctx.fillStyle = '#1c100e';
    ctx.fillRect(0, 437, W, 20);
    ctx.fillStyle = 'rgba(224, 152, 103, .14)';
    ctx.fillRect(0, 437, W, 1);
    ctx.fillStyle = 'rgba(0,0,0,.2)';
    for (let x = 25; x < W; x += 80) ctx.fillRect(x, 444, 43, 2);
    drawEmbers(time);
  }

  function drawEmbers(time) {
    for (let i = 0; i < 11; i += 1) {
      const x = (i * 113 + time * (8 + i % 4) * 5) % 930 + 15;
      const y = 405 - ((time * (14 + i % 5) * 8 + i * 41) % 265);
      const alpha = 0.2 + 0.3 * Math.sin(time * 2 + i);
      ctx.fillStyle = `rgba(255, 139, 66, ${Math.max(0.05, alpha)})`;
      ctx.beginPath();
      ctx.arc(x, y, i % 3 === 0 ? 1.6 : 1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawTube(tube, time) {
    const x = tubeX(tube.index);
    const top = 143;
    const bottom = 390;
    const width = 60;
    const activeNode = tube.nodes.some(node => nodeIsActive(node));
    const totalLocked = tube.nodes.filter(node => node.locked).length;
    const elevationMax = Math.max(1000, ...LEVELS[activeLevel].targets);
    const levelHeight = totalLocked ? (tube.elevation / elevationMax) * 202 : 0;

    ctx.save();
    ctx.shadowColor = activeNode ? 'rgba(236, 117, 55, .3)' : 'transparent';
    ctx.shadowBlur = activeNode ? 18 : 0;
    const body = ctx.createLinearGradient(x - width / 2, 0, x + width / 2, 0);
    body.addColorStop(0, 'rgba(213, 232, 224, .035)');
    body.addColorStop(0.18, 'rgba(234, 249, 242, .1)');
    body.addColorStop(0.5, 'rgba(166, 206, 194, .035)');
    body.addColorStop(0.84, 'rgba(245, 248, 224, .14)');
    body.addColorStop(1, 'rgba(180, 214, 203, .045)');
    roundedRect(x - width / 2, top, width, bottom - top, 14);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.strokeStyle = tube.cracked ? 'rgba(255, 123, 64, .75)' : 'rgba(196, 224, 213, .5)';
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.restore();

    ctx.save();
    roundedRect(x - 25, top + 8, 50, bottom - top - 15, 8);
    ctx.clip();
    if (levelHeight > 0) {
      const waterTop = bottom - 13 - levelHeight;
      const liquid = ctx.createLinearGradient(0, waterTop, 0, bottom);
      liquid.addColorStop(0, '#ebb777');
      liquid.addColorStop(0.3, '#ce7045');
      liquid.addColorStop(1, 'rgba(155, 66, 42, .77)');
      ctx.fillStyle = liquid;
      ctx.fillRect(x - 25, waterTop, 50, bottom - waterTop);
      ctx.fillStyle = 'rgba(255, 232, 174, .52)';
      ctx.fillRect(x - 22, waterTop + 1, 44, 1.5);
    }

    tube.nodes.forEach((node, nodeIndex) => {
      const nodeHeat = clamp((node.temp - 30) / 80, 0, 1);
      if (!nodeHeat) return;
      const heatGlow = ctx.createRadialGradient(x, bottom - 17, 2, x, bottom - 17, 44);
      heatGlow.addColorStop(0, `rgba(255, 128, 48, ${nodeHeat * 0.28})`);
      heatGlow.addColorStop(1, 'rgba(255, 91, 28, 0)');
      ctx.fillStyle = heatGlow;
      ctx.fillRect(x - 45, bottom - 65, 90, 60);
      node.bubbles.forEach(bubble => {
        const bx = x + bubble.x;
        const by = bottom - 16 + bubble.y;
        ctx.beginPath();
        ctx.arc(bx, by, bubble.radius, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 221, 175, .38)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 243, 212, .62)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      });
      if (nodeIsActive(node) && node.temp > node.boilTemp - 7) {
        ctx.strokeStyle = `rgba(255, 186, 114, ${0.08 + 0.06 * Math.sin(time * 20 + nodeIndex)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(x, bottom - 42, 17 + Math.sin(time * 14) * 2, 3, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    });
    ctx.restore();

    ctx.strokeStyle = 'rgba(243, 241, 214, .42)';
    ctx.lineWidth = 1;
    for (let tick = 0; tick <= 10; tick += 1) {
      const y = bottom - 16 - tick * 20;
      ctx.beginPath();
      ctx.moveTo(x + 18, y);
      ctx.lineTo(x + (tick % 2 === 0 ? 26 : 22), y);
      ctx.stroke();
    }

    drawCeramicCap(x, top - 5, width + 10, true);
    drawCeramicCap(x, bottom - 2, width + 10, false);
    text(String(tube.index + 1).padStart(2, '0'), x, 129, 9, '#c49b78', { align: 'center', font: "'DM Mono', monospace", spacing: 1 });
    text(`${tube.elevation}m`, x + 38, bottom - levelHeight - 4, 8, tube.elevation ? '#f5cb91' : '#927763', { font: "'DM Mono', monospace" });

    const active = activeTarget();
    const nextForTube = active && active.shaft === tube.index ? nodeAt(active.shaft, active.node) : null;
    if (nextForTube) drawTargetIndicator(x + width / 2 + 23, bottom - (nextForTube.target / elevationMax) * 202, nextForTube, time);

    tube.nodes.forEach((node, nodeIndex) => drawBurner(node, x, nodeIndex, tube.nodes.length, time));
  }

  function drawCeramicCap(x, y, width, isTop) {
    ctx.fillStyle = isTop ? '#b96745' : '#8f4935';
    roundedRect(x - width / 2, y, width, 11, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 205, 153, .52)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = 'rgba(36, 18, 14, .55)';
    ctx.fillRect(x - width / 2 + 5, y + (isTop ? 8 : 1), width - 10, 2);
    ctx.fillStyle = 'rgba(240, 186, 134, .52)';
    ctx.fillRect(x - width / 2 + 3, y + 2, width - 6, 1);
  }

  function drawTargetIndicator(x, y, node, time) {
    const fogAlpha = targetVisibility(x);
    const activeGlow = nodeIsActive(node) ? 0.25 + 0.12 * Math.sin(time * 5) : 0.12;
    ctx.save();
    ctx.globalAlpha = fogAlpha;
    ctx.shadowColor = 'rgba(247, 185, 92, .6)';
    ctx.shadowBlur = nodeIsActive(node) ? 10 : 0;
    ctx.fillStyle = '#bd8b4e';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 10, y - 6);
    ctx.lineTo(x + 10, y + 6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 219, 143, .78)';
    ctx.stroke();
    ctx.fillStyle = `rgba(252, 205, 114, ${activeGlow})`;
    ctx.fillRect(x - 2, y - 1, 12, 2);
    text(`${node.target}m`, x + 16, y + 3, 9, '#f4d29a', { font: "'DM Mono', monospace" });
    ctx.restore();
  }

  function targetVisibility(x) {
    const dual = LEVELS[activeLevel].strictOrder;
    const front = fogProgress * 1050 - 160;
    const covered = dual ? Math.max(front - x, front - (960 - x)) : front - x;
    return clamp(1 - covered / 110, 0.16, 1);
  }

  function nodePosition(nodeIndex, total) {
    const gap = Math.min(24, 58 / Math.max(1, total));
    return { xOffset: (nodeIndex - (total - 1) / 2) * gap, y: 410 };
  }

  function drawBurner(node, shaftCenter, nodeIndex, total, time) {
    const pos = nodePosition(nodeIndex, total);
    const x = shaftCenter + pos.xOffset;
    const y = pos.y;
    const active = nodeIsActive(node);
    const hot = clamp((node.temp - 30) / 65, 0, 1);
    const cobalt = node.glaze === 'cobalt';
    const trim = cobalt ? '#547b94' : '#d09a52';
    const color = node.locked ? '#84ad91' : trim;

    ctx.save();
    if (active) {
      ctx.shadowColor = node.pressure >= 0.9 ? '#ff4b37' : node.temp > 48 ? '#f18a43' : 'rgba(232, 145, 83, .8)';
      ctx.shadowBlur = node.temp > 48 ? 16 + hot * 8 : 10;
    }
    ctx.fillStyle = '#32201a';
    ctx.strokeStyle = active ? '#f4bc76' : 'rgba(207, 165, 122, .52)';
    ctx.lineWidth = active ? 1.7 : 1;
    ctx.beginPath();
    ctx.arc(x, y, active ? 12 : 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = node.locked ? '#d3e2be' : '#f1bb79';
    ctx.beginPath();
    ctx.arc(x, y, 2, 0, Math.PI * 2);
    ctx.fill();

    if (hot > 0.06 && !node.locked) {
      const flameHeight = 7 + hot * 15 + Math.sin(time * 17 + nodeIndex) * 2;
      ctx.globalAlpha = 0.36 + hot * 0.54;
      ctx.fillStyle = cobalt ? '#79c7dc' : '#ff9b50';
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = 10 + hot * 10;
      ctx.beginPath();
      ctx.moveTo(x - 5, y - 8);
      ctx.quadraticCurveTo(x - 10, y - flameHeight, x, y - flameHeight - 2);
      ctx.quadraticCurveTo(x + 10, y - flameHeight, x + 5, y - 8);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    if (active) {
      ctx.strokeStyle = 'rgba(255, 206, 137, .65)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, 17 + Math.sin(time * 5) * 1.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    const label = node.locked ? 'LOCKED' : `${Math.round(node.temp)}°`;
    text(label, x, y + 23, 8, node.locked ? '#a8c8a9' : hot > 0.3 ? '#ffc382' : '#c1a28a', {
      align: 'center', font: "'DM Mono', monospace"
    });
    if (active) {
      text(`N${nodeIndex + 1}`, x, y + 35, 7, '#cba980', { align: 'center', font: "'DM Mono', monospace" });
    }
  }

  function drawCracks() {
    if (crackWarning) {
      ctx.save();
      ctx.globalAlpha = 0.55 + Math.sin(timeInLevel * 15) * 0.2;
      ctx.strokeStyle = '#ffae64';
      ctx.shadowColor = '#ff7038';
      ctx.shadowBlur = 10;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(crackWarning.x, crackWarning.y, 7 + Math.sin(timeInLevel * 12) * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(crackWarning.x - 3, crackWarning.y);
      ctx.lineTo(crackWarning.x + 3, crackWarning.y);
      ctx.stroke();
      ctx.restore();
    }
    cracks.forEach(crack => {
      const alpha = Math.min(1, (crack.duration - crack.life) / 0.8);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = '#ff7138';
      ctx.shadowColor = '#ff5a23';
      ctx.shadowBlur = 11;
      ctx.lineWidth = crack.width;
      ctx.beginPath();
      const segmentCount = Math.floor((crack.points.length - 1) * clamp(crack.life / 0.8, 0, 1));
      crack.points.slice(0, segmentCount + 1).forEach((point, index) => {
        if (index === 0) ctx.moveTo(point.x, point.y);
        else ctx.lineTo(point.x, point.y);
      });
      ctx.stroke();
      ctx.shadowBlur = 3;
      ctx.strokeStyle = 'rgba(255, 207, 128, .82)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
      ctx.restore();
    });
    heatPockets.forEach(pocket => {
      ctx.save();
      ctx.globalAlpha = Math.min(0.45, pocket.life / 8);
      const glow = ctx.createRadialGradient(pocket.x, pocket.y, 3, pocket.x, pocket.y, 68);
      glow.addColorStop(0, 'rgba(255, 118, 45, .55)');
      glow.addColorStop(1, 'rgba(255, 91, 30, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(pocket.x - 70, pocket.y - 70, 140, 140);
      ctx.restore();
    });
  }

  function drawFog(time) {
    const level = LEVELS[activeLevel];
    const front = fogProgress * 1050 - 180;
    const alpha = 0.1 + fogProgress * 0.22;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    fogWisps.forEach(wisp => {
      const x = front + (wisp.x % 320) - 100;
      const y = wisp.y + Math.sin(wisp.phase + time) * 9;
      const cloud = ctx.createRadialGradient(x, y, 8, x, y, wisp.width);
      cloud.addColorStop(0, `rgba(197, 182, 161, ${alpha})`);
      cloud.addColorStop(0.58, `rgba(185, 173, 155, ${alpha * 0.52})`);
      cloud.addColorStop(1, 'rgba(185, 173, 155, 0)');
      ctx.fillStyle = cloud;
      ctx.fillRect(x - wisp.width, y - wisp.width * 0.5, wisp.width * 2, wisp.width);
    });
    if (level.strictOrder) {
      const rightFront = 960 - front;
      fogWisps.forEach((wisp, index) => {
        const x = rightFront - (wisp.x % 260);
        const y = wisp.y + Math.sin(wisp.phase + time + 2) * 9;
        const cloud = ctx.createRadialGradient(x, y, 8, x, y, wisp.width);
        cloud.addColorStop(0, `rgba(197, 182, 161, ${alpha})`);
        cloud.addColorStop(1, 'rgba(185, 173, 155, 0)');
        ctx.fillStyle = cloud;
        ctx.fillRect(x - wisp.width, y - wisp.width / 2, wisp.width * 2, wisp.width);
        if (index === 0) ctx.fillRect(0, 150, 1, 1);
      });
    }
    ctx.restore();
  }

  function drawWindStreaks(time) {
    if (crossDraft <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = Math.min(0.7, crossDraft * 11);
    ctx.strokeStyle = 'rgba(233, 208, 175, .55)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 13; i += 1) {
      const y = 145 + (i * 23) % 270;
      const x = (i * 113 + time * 150) % 980 - 15;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 18 + crossDraft * 190, y + Math.sin(time * 4 + i) * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawSparks() {
    sparks.forEach(spark => {
      ctx.save();
      ctx.globalAlpha = clamp(spark.life / spark.maxLife, 0, 1);
      ctx.fillStyle = spark.color;
      ctx.shadowColor = spark.color;
      ctx.shadowBlur = 9;
      ctx.beginPath();
      ctx.arc(spark.x, spark.y, 1.4 + (spark.life / spark.maxLife), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  function drawSteamParticles() {
    steamParticles.forEach(particle => {
      ctx.save();
      ctx.globalAlpha = clamp(particle.life / particle.maxLife, 0, 0.45);
      ctx.fillStyle = '#e9d8bd';
      ctx.shadowColor = '#e6d4bb';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.ellipse(particle.x, particle.y, particle.size * 0.65, particle.size, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  // Instrument panel and overlays
  function drawHUD() {
    const level = LEVELS[activeLevel];
    ctx.fillStyle = '#1d110f';
    ctx.fillRect(0, 0, W, 62);
    ctx.fillStyle = 'rgba(217, 153, 106, .25)';
    ctx.fillRect(0, 61, W, 1);

    text('CHAMBER INTEGRITY', 28, 20, 8, '#a98b74', { font: "'DM Mono', monospace", spacing: 1 });
    for (let i = 0; i < 3; i += 1) drawIntegrityIcon(31 + i * 23, 40, i < integrity);

    const target = activeTarget();
    const current = tubes[selected.shaft];
    const targetIsVisible = target && targetVisibility(tubeX(target.shaft) + 83) >= 0.55;
    const targetValue = target ? (targetIsVisible ? nodeAt(target.shaft, target.node).target : '???') : '—';
    text('TARGET / CURRENT ELEVATION', W / 2, 17, 8, '#987c68', { align: 'center', font: "'DM Mono', monospace", spacing: 1 });
    text(`${targetValue}m`, W / 2 - 18, 43, 19, '#e8c48f', { align: 'right', weight: 600, font: "'DM Mono', monospace" });
    text('/', W / 2, 42, 13, '#815c46', { align: 'center', font: "'DM Mono', monospace" });
    text(`${current ? current.elevation : 0}m`, W / 2 + 18, 43, 19, '#d6a77a', { weight: 600, font: "'DM Mono', monospace" });
    text(`SHAFT ${String(selected.shaft + 1).padStart(2, '0')}`, W / 2, 56, 7, '#987c68', { align: 'center', font: "'DM Mono', monospace", spacing: 1 });

    text(`FOG ${String(obscurationPercent).padStart(2, '0')}%`, 757, 19, 8, '#c2a18a', { font: "'DM Mono', monospace", spacing: 1 });
    panel(757, 27, 128, 5, 'rgba(226, 189, 154, .12)', 'rgba(222, 181, 139, .25)');
    panel(758, 28, 126 * obscurationPercent / 100, 3, obscurationPercent > 75 ? '#d8643f' : '#b98556');
    if (crossDraft > 0.01) {
      text('GUST ACTIVE', 757, 43, 7, '#e99a62', { font: "'DM Mono', monospace" });
    } else if (level.crossDraftFrequency && crossDraftTimer <= 2.5) {
      text(`GUST IN ${crossDraftTimer.toFixed(1)}s`, 757, 43, 7, '#e0b07b', { font: "'DM Mono', monospace" });
    } else if (fogRelief > 0) {
      text(`LULL ${fogRelief.toFixed(1)}s`, 757, 43, 7, '#c8b392', { font: "'DM Mono', monospace" });
    }
    panel(894, 12, 46, 34, 'rgba(69, 39, 29, .75)', 'rgba(193, 139, 97, .35)');
    text('R', 917, 29, 12, '#edc795', { align: 'center', weight: 700, font: "'DM Mono', monospace" });
    text('RESTART', 917, 40, 6, '#a98770', { align: 'center', font: "'DM Mono', monospace", spacing: 0.5 });

    ctx.fillStyle = 'rgba(24, 14, 12, .91)';
    ctx.fillRect(0, 457, W, 83);
    ctx.fillStyle = 'rgba(216, 152, 105, .23)';
    ctx.fillRect(0, 457, W, 1);
    text(`${String(activeLevel + 1).padStart(2, '0')}  /  ${level.name}`, 28, 477, 9, '#ddbb91', { font: "'DM Mono', monospace", spacing: 0.7 });

    const node = currentNode();
    const tempLabel = node ? `${Math.round(node.temp)}°` : '--';
    const boil = node ? `${Math.round(node.boilTemp)}°` : '--';
    text('SELECTED BURNER', 28, 500, 7, '#947660', { font: "'DM Mono', monospace", spacing: 1 });
    text(`S${selected.shaft + 1} · N${selected.node + 1}`, 28, 519, 12, node && node.glaze === 'cobalt' ? '#95c1ce' : '#e5b675', { font: "'DM Mono', monospace" });

    text('TEMPERATURE', 225, 500, 7, '#947660', { font: "'DM Mono', monospace", spacing: 1 });
    text(tempLabel, 225, 520, 17, node && node.temp >= node.boilTemp - 5 ? '#ffb873' : '#e6d1b3', { font: "'DM Mono', monospace" });
    panel(273, 509, 120, 5, 'rgba(226, 189, 154, .12)', 'rgba(222, 181, 139, .2)');
    if (node) {
      const windowStart = 274 + 118 * clamp((node.boilTemp - 2) / node.maxTemp, 0, 1);
      const windowEnd = 274 + 118 * clamp((node.boilTemp + 9) / node.maxTemp, 0, 1);
      ctx.fillStyle = 'rgba(248, 198, 117, .26)';
      ctx.fillRect(windowStart, 507, windowEnd - windowStart, 8);
    }
    panel(274, 510, 118 * (node ? clamp(node.temp / node.maxTemp, 0, 1) : 0), 3, node && node.temp >= node.boilTemp - 5 ? '#e78147' : '#b48c64');
    const boilX = 274 + 118 * (node ? node.boilTemp / node.maxTemp : 0.7);
    ctx.fillStyle = '#f1d09a';
    ctx.fillRect(boilX, 506, 1, 11);
    text(`BOIL ${boil}`, 274, 529, 7, '#ab9078', { font: "'DM Mono', monospace" });

    const label = node && node.locked ? 'READING LOCKED' : node && node.dampened ? 'DAMPENED' : node && node.temp > node.boilTemp - 7 ? 'RELEASE TO LOCK' : 'HEAT TO BOIL';
    const badgeColor = node && node.temp > node.boilTemp - 7 ? '#d5834d' : '#61483a';
    const pressure = node ? clamp(node.pressure / 1.15, 0, 1) : 0;
    const danger = node && node.pressure >= 0.9;
    text(`${danger ? 'VENT SOON' : 'PRESSURE'} ${Math.round(pressure * 100)}%`, 426, 488, 7, danger ? '#f07858' : '#aa8c73', { font: "'DM Mono', monospace", spacing: 0.6 });
    panel(426, 489, 125, 3, 'rgba(226, 189, 154, .12)', 'rgba(222, 181, 139, .2)');
    panel(427, 490, 123 * pressure, 1, danger ? '#e04f3c' : pressure > 0.75 ? '#e78147' : '#b48c64');
    panel(426, 493, 125, 29, 'rgba(56, 34, 26, .8)', 'rgba(190, 132, 87, .3)');
    ctx.fillStyle = badgeColor;
    ctx.beginPath();
    ctx.arc(440, 507, 3, 0, Math.PI * 2);
    ctx.fill();
    text(danger && node && !node.locked ? 'VENT NOW' : label, 449, 510, 8, danger ? '#ff9a79' : '#e3c39b', { font: "'DM Mono', monospace", spacing: 0.5 });
    text(node && node.ventTimer > 0 ? 'VENT COOLING' : 'S VENT READY', 426, 531, 7, '#aa8c73', { font: "'DM Mono', monospace", spacing: 0.5 });

    text('GLAZE', 587, 500, 7, '#947660', { font: "'DM Mono', monospace", spacing: 1 });
    const isCobalt = node && node.glaze === 'cobalt';
    text(isCobalt ? 'COBALT' : 'OCHRE', 587, 519, 10, isCobalt ? '#93c4d2' : '#e2b56f', { font: "'DM Mono', monospace" });
    text(isCobalt ? 'QUICK / QUICK' : 'SLOW / RETENTIVE', 587, 530, 6, '#8e7563', { font: "'DM Mono', monospace", spacing: 0.4 });

    const lockedCount = tubes.reduce((sum, tube) => sum + tube.nodes.filter(item => item.locked).length, 0);
    text('CALIBRATION', 755, 500, 7, '#947660', { font: "'DM Mono', monospace", spacing: 1 });
    text(`${lockedCount} / ${sequence.length}`, 755, 519, 12, '#e3c39b', { font: "'DM Mono', monospace" });
    text(`SCORE ${score}  ·  BEST ${bestScore}`, 755, 531, 7, '#c6a37f', { font: "'DM Mono', monospace", spacing: 0.5 });

    ctx.fillStyle = 'rgba(130, 100, 76, .9)';
    ctx.fillRect(28, 536, 905, 1);
    text('← → SHAFT     ↑ ↓ BURNER', 30, 451, 7, '#9d806a', { font: "'DM Mono', monospace", spacing: 0.6 });
    text('HOLD SPACE / CLICK  ·  RELEASE AT BOIL  ·  S VENT  ·  SHIFT DAMPEN', 932, 451, 7, '#9d806a', { align: 'right', font: "'DM Mono', monospace", spacing: 0.4 });
  }

  function drawIntegrityIcon(x, y, full) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = full ? '#bd7050' : 'rgba(112, 71, 57, .22)';
    ctx.strokeStyle = full ? '#e0a17a' : 'rgba(191, 129, 102, .36)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-7, -6);
    ctx.lineTo(5, -6);
    ctx.lineTo(7, -2);
    ctx.lineTo(6, 6);
    ctx.lineTo(-6, 6);
    ctx.lineTo(-7, -2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawMenu(time) {
    drawBackground(time);
    tubes.forEach(tube => drawTube(tube, time));
    drawFog(time);
    panel(0, 0, W, 62, 'rgba(26, 15, 13, .94)');
    text('G1244  /  FIELD INSTRUMENTS', 34, 28, 9, '#c69a72', { font: "'DM Mono', monospace", spacing: 1.5 });
    text('A PRACTICE IN PRESSURE & PATIENCE', 926, 29, 8, '#977963', { align: 'right', font: "'DM Mono', monospace", spacing: 1 });

    ctx.fillStyle = 'rgba(19, 12, 10, .77)';
    ctx.fillRect(0, 62, W, 395);
    ctx.strokeStyle = 'rgba(215, 164, 120, .25)';
    ctx.strokeRect(54, 91, 852, 338);
    text('ROYAL KILN WORKS   ·   ALTITUDE DIVISION', 480, 128, 8, '#d09362', { align: 'center', font: "'DM Mono', monospace", spacing: 2 });
    text('CERAMIC', 480, 187, 39, '#f0d4ae', { align: 'center', weight: 600, font: "'Playfair Display', Georgia, serif", spacing: 3 });
    text('HYPSOMETER', 480, 231, 39, '#f0d4ae', { align: 'center', weight: 600, font: "'Playfair Display', Georgia, serif", spacing: 3 });
    ctx.fillStyle = '#ac5737';
    ctx.fillRect(440, 251, 80, 1);
    text('CALIBRATE THE MOUNTAIN. SURVIVE THE KILN.', 480, 274, 9, '#c79e7c', { align: 'center', font: "'DM Mono', monospace", spacing: 1 });

    text('SELECT A FIRING', 480, 307, 8, '#aa8c73', { align: 'center', font: "'DM Mono', monospace", spacing: 1.5 });
    LEVELS.forEach((level, index) => {
      const x = 250 + index * 155;
      const isSelected = selectedLevel === index;
      panel(x, 321, 140, 43, isSelected ? 'rgba(135, 64, 42, .68)' : 'rgba(63, 39, 30, .75)', isSelected ? 'rgba(231, 163, 106, .75)' : 'rgba(196, 145, 104, .28)');
      text(`0${index + 1}`, x + 17, 339, 8, isSelected ? '#ffc484' : '#bd9878', { font: "'DM Mono', monospace" });
      text(level.name, x + 17, 353, 8, isSelected ? '#f0d7b6' : '#b89b81', { font: "'DM Mono', monospace" });
    });
    text('ENTER  /  BEGIN', 480, 392, 9, '#f1c58f', { align: 'center', font: "'DM Mono', monospace", spacing: 1.2, shadow: '#c86e3d', blur: 8 });
    text('↑ ↓ CHOOSE LEVEL', 480, 411, 7, '#9d8069', { align: 'center', font: "'DM Mono', monospace", spacing: 1 });

    const tips = [
      { x: 91, y: 114, title: 'THE BURNER', copy: 'Hold to raise the mercury.' },
      { x: 655, y: 164, title: 'THE BOILING ZONE', copy: 'Release at the gold mark.' },
      { x: 774, y: 265, title: 'THE TARGET', copy: 'Remember your elevation.' }
    ];
    tips.forEach((tip, index) => {
      const pulse = 0.4 + Math.sin(time * 2 + index) * 0.13;
      ctx.fillStyle = `rgba(229, 151, 83, ${pulse})`;
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
      text(tip.title, tip.x + 10, tip.y + 2, 7, '#d8a678', { font: "'DM Mono', monospace", spacing: 0.5 });
      text(tip.copy, tip.x + 10, tip.y + 14, 7, '#987b67', { font: "'DM Sans', sans-serif" });
    });

    ctx.fillStyle = 'rgba(24, 14, 12, .91)';
    ctx.fillRect(0, 457, W, 83);
    ctx.fillStyle = 'rgba(216, 152, 105, .23)';
    ctx.fillRect(0, 457, W, 1);
    text('A FIELD GUIDE TO THE FOUR MASTER KILNS', 30, 487, 9, '#d5b08a', { font: "'DM Mono', monospace", spacing: 0.7 });
    text('SPACE / CLICK  HEAT', 30, 512, 8, '#c39a77', { font: "'DM Mono', monospace" });
    text('RELEASE  LOCK READING', 290, 512, 8, '#c39a77', { font: "'DM Mono', monospace" });
    text('S  VENT', 570, 512, 8, '#c39a77', { font: "'DM Mono', monospace" });
    text('SHIFT  DAMPEN', 727, 512, 8, '#c39a77', { font: "'DM Mono', monospace" });
    text('A RECORD OF THE ROYAL SOCIETY  ·  1884', 930, 531, 7, '#876c5b', { align: 'right', font: "'DM Mono', monospace", spacing: 0.6 });
  }

  function drawOverlay(title, subtitle, primary, secondary, stamp) {
    ctx.fillStyle = 'rgba(15, 9, 8, .79)';
    ctx.fillRect(0, 0, W, H);
    panel(265, 150, 430, 242, 'rgba(39, 23, 18, .98)', 'rgba(204, 148, 103, .58)');
    ctx.strokeStyle = 'rgba(204, 148, 103, .22)';
    ctx.strokeRect(274, 159, 412, 224);
    text(stamp, 480, 190, 8, '#ce8d5d', { align: 'center', font: "'DM Mono', monospace", spacing: 1.8 });
    text(title, 480, 235, 27, '#f0d6b1', { align: 'center', weight: 600, font: "'Playfair Display', Georgia, serif" });
    text(subtitle, 480, 260, 9, '#bf9e80', { align: 'center', font: "'DM Sans', sans-serif" });
    if (state === states.GAME_OVER) {
      text(gameOverReason, 480, 292, 8, '#e18a5c', { align: 'center', font: "'DM Mono', monospace", spacing: 0.7 });
    } else {
      text(`TOTAL CALIBRATION TIME   ${formatTime(totalCalibrationTime)}`, 480, 292, 8, '#c5a27e', { align: 'center', font: "'DM Mono', monospace", spacing: 1 });
      text(completionMedal(), 480, 307, 7, '#e6bf82', { align: 'center', font: "'DM Mono', monospace", spacing: 1 });
    }
    panel(356, 318, 248, 35, 'rgba(142, 70, 43, .73)', 'rgba(228, 166, 112, .5)');
    text(primary, 480, 340, 9, '#f1d3ac', { align: 'center', font: "'DM Mono', monospace", spacing: 1 });
    text(secondary, 480, 371, 7, '#a98a70', { align: 'center', font: "'DM Mono', monospace", spacing: 0.6 });
  }

  function formatTime(seconds) {
    const whole = Math.floor(seconds);
    return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
  }

  function completionMedal() {
    const average = (score - levelStartScore) / Math.max(1, sequence.length);
    if (average >= 130 && integrity === 3) return 'GOLD PRECISION SEAL';
    if (average >= 95 && integrity >= 2) return 'SILVER PRECISION SEAL';
    return 'BRONZE PRECISION SEAL';
  }

  function drawGame(time) {
    ctx.save();
    if (screenShake > 0) ctx.translate(random(-4, 4) * screenShake * 2, random(-3, 3) * screenShake * 2);
    drawBackground(time);
    drawWindStreaks(time);
    drawCracks();
    tubes.forEach(tube => drawTube(tube, time));
    drawFog(time);
    drawSparks();
    drawSteamParticles();
    drawHUD();
    ctx.restore();

    if (state === states.LEVEL_COMPLETE) {
      const nextName = LEVELS[activeLevel + 1].name;
      drawOverlay('A CLEAN READING', `The firing pit is stable. Next: ${nextName}.`, 'ENTER  /  NEXT FIRING', 'R  /  REPEAT THIS LEVEL', 'LEVEL CALIBRATED');
    } else if (state === states.GAME_OVER) {
      drawOverlay('THE KILN HAS FALLEN', 'The chamber can no longer hold pressure.', 'R  /  FIRE AGAIN', 'ENTER  /  RETURN TO THE FIELD GUIDE', 'CALIBRATION LOST');
    } else if (state === states.VICTORY) {
      drawOverlay('THE SUMMIT, MEASURED', 'Four kilns calibrated. The mountain is yours.', 'R  /  MASTER THE KILN AGAIN', 'ENTER  /  RETURN TO THE FIELD GUIDE', 'GRAND CALIBRATION COMPLETE');
    }
  }

  function render(time) {
    beginFrame();
    if (state === states.MENU) drawMenu(time);
    else drawGame(time);
  }

  // Keyboard and pointer controls
  function canvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / W, rect.height / H);
    return {
      x: (event.clientX - rect.left - (rect.width - W * scale) / 2) / scale,
      y: (event.clientY - rect.top - (rect.height - H * scale) / 2) / scale
    };
  }

  function chooseMenuLevel(x, y) {
    if (y >= 321 && y <= 367 && x >= 250 && x <= 870) {
      selectedLevel = clamp(Math.floor((x - 250) / 155), 0, 3);
      return true;
    }
    return false;
  }

  function selectNearestNode(x, y) {
    let best = null;
    let distance = Infinity;
    tubes.forEach((tube, shaftIndex) => {
      const center = tubeX(shaftIndex);
      tube.nodes.forEach((node, nodeIndex) => {
        const pos = nodePosition(nodeIndex, tube.nodes.length);
        const dx = x - (center + pos.xOffset);
        const dy = y - pos.y;
        const score = Math.sqrt(dx * dx + dy * dy);
        if (score < distance) {
          distance = score;
          best = { shaft: shaftIndex, node: nodeIndex };
        }
      });
    });
    if (!best || distance > 36) return false;
    selected = best;
    return true;
  }

  function selectNearestShaft(x) {
    let closest = 0;
    let distance = Infinity;
    tubes.forEach((tube, index) => {
      const delta = Math.abs(tubeX(index) - x);
      if (delta < distance) {
        distance = delta;
        closest = index;
      }
    });
    setSelected(closest, selected.node);
  }

  canvas.addEventListener('pointermove', event => {
    pointer = canvasPoint(event);
    if (pointerHeld) {
      selectNearestNode(pointer.x, pointer.y);
    } else if (state === states.PLAYING) {
      selectNearestNode(pointer.x, pointer.y);
    }
  });

  canvas.addEventListener('pointerdown', event => {
    event.preventDefault();
    pointer = canvasPoint(event);
    if (event.button === 2) {
      if (state === states.PLAYING) {
        if (!selectNearestNode(pointer.x, pointer.y)) selectNearestShaft(pointer.x);
        dampenNode(currentNode());
      }
      return;
    }

    if (state === states.MENU) {
      if (chooseMenuLevel(pointer.x, pointer.y)) return;
      if (pointer.y >= 374 && pointer.y <= 422) resetLevel(selectedLevel);
      else if (pointer.x < 265 && pointer.y > 300 && pointer.y < 380) selectedLevel = (selectedLevel + 3) % 4;
      else if (pointer.x > 695 && pointer.y > 300 && pointer.y < 380) selectedLevel = (selectedLevel + 1) % 4;
      return;
    }

    if (pointer.x >= 890 && pointer.y < 52) {
      resetLevel(activeLevel);
      return;
    }
    if (state === states.LEVEL_COMPLETE) {
      if (pointer.y >= 310 && pointer.y <= 360) resetLevel(activeLevel + 1);
      return;
    }
    if (state === states.GAME_OVER || state === states.VICTORY) {
      if (pointer.y >= 310 && pointer.y <= 360) resetLevel(activeLevel);
      return;
    }
    if (state !== states.PLAYING) return;
    if (pointer.y > 457) {
      if (pointer.x < 180) ventNode(currentNode());
      return;
    }
    if (pointer.y < 62 && pointer.x > 890) {
      resetLevel(activeLevel);
      return;
    }
    if (!selectNearestNode(pointer.x, pointer.y)) selectNearestShaft(pointer.x);
    pointerHeld = true;
    startHeating();
    canvas.setPointerCapture(event.pointerId);
  });

  canvas.addEventListener('pointerup', event => {
    if (event.button === 2) return;
    pointerHeld = false;
    releaseHeating();
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointercancel', () => {
    pointerHeld = false;
    releaseHeating();
  });
  canvas.addEventListener('contextmenu', event => event.preventDefault());

  window.addEventListener('keydown', event => {
    const key = event.key.toLowerCase();
    if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) event.preventDefault();

    if (key === 'r') {
      resetLevel(state === states.MENU ? selectedLevel : activeLevel);
      return;
    }
    if (state === states.MENU) {
      if (key === 'arrowleft' || key === 'arrowup') selectedLevel = (selectedLevel + 3) % 4;
      else if (key === 'arrowright' || key === 'arrowdown') selectedLevel = (selectedLevel + 1) % 4;
      else if (key === 'enter' || key === ' ') resetLevel(selectedLevel);
      return;
    }
    if (state === states.LEVEL_COMPLETE) {
      if (key === 'enter' || key === ' ') resetLevel(activeLevel + 1);
      return;
    }
    if (state === states.GAME_OVER || state === states.VICTORY) {
      if (key === 'enter') state = states.MENU;
      return;
    }
    if (state !== states.PLAYING) return;
    if (key === 'arrowleft') setSelected(selected.shaft - 1, selected.node);
    else if (key === 'arrowright') setSelected(selected.shaft + 1, selected.node);
    else if (key === 'arrowup') selectedNext(-1);
    else if (key === 'arrowdown') selectedNext(1);
    else if (key === ' ') startHeating();
    else if (key === 's') ventNode(currentNode());
    else if (key === 'shift') dampenNode(currentNode());
  });

  window.addEventListener('keyup', event => {
    if (event.key === ' ') releaseHeating();
  });
  window.addEventListener('blur', () => {
    releaseAllInput();
  });
  window.addEventListener('resize', resizeCanvas);

  function frame(timestamp) {
    const time = timestamp / 1000;
    const dt = previousTime ? clamp(time - previousTime, 0, 0.05) : 0;
    previousTime = time;
    update(dt);
    render(time);
    window.requestAnimationFrame(frame);
  }

  // Initialize one instrument assembly for the animated field-guide screen.
  const menuLevel = LEVELS[0];
  tubes = Array.from({ length: menuLevel.shafts }, (_, shaftIndex) => ({
    index: shaftIndex,
    elevation: 0,
    cracked: false,
    nodes: [new BurnerNode(shaftIndex, 0, currentGlaze(menuLevel, shaftIndex, 0), menuLevel.targets[shaftIndex])]
  }));
  selected = { shaft: 0, node: 0 };
  resizeCanvas();
  window.requestAnimationFrame(frame);
})();
