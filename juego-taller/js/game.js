/**
 * Neon Breakout — Motor principal del juego (Paso 3).
 * Incluye patrones de niveles, bloques reforzados, partículas neón y audio sintetizado.
 */

import { LocalMomentPlayer, NeonAudio } from "./audio.js";

const LOGICAL_WIDTH = 480;
const LOGICAL_HEIGHT = 640;
const STORAGE_KEY = "neon_breakout_highscore";
const MAX_BALLS = 12;
const POWERUP_FALL_SPEED = 145;
const POWERUP_DROP_CHANCE = 0.28;
const GUARANTEED_DROP_EVERY = 4;

const NEON_PALETTE = [
  { fill: "#ff2bd6", glow: "rgba(255, 43, 214, 0.85)", points: 50 },
  { fill: "#ffbe0b", glow: "rgba(255, 190, 11, 0.85)", points: 40 },
  { fill: "#8cff2e", glow: "rgba(140, 255, 46, 0.85)", points: 30 },
  { fill: "#00f5ff", glow: "rgba(0, 245, 255, 0.85)", points: 20 },
  { fill: "#7b61ff", glow: "rgba(123, 97, 255, 0.85)", points: 10 },
];

const ARMOR_BORDERS = {
  2: "#ffffff",
  3: "#ffbe0b",
  4: "#00f5ff",
  5: "#ff2bd6",
};

const LEVEL_LAYOUTS = [
  // Nivel 1: Umbral Reforzado (hasta 3 golpes + pilares irrompibles)
  [
    "23322332",
    "12211221",
    "X112211X",
    "11111111",
    "10111101",
  ],
  // Nivel 2: Fortaleza de Titanio (hasta 4 golpes + barreras X con pasillos)
  [
    "34322343",
    "23233232",
    "XX0220XX",
    "12133121",
    "011XX110",
    "11111111",
  ],
  // Nivel 3: Núcleo Blindado (bloques de 5 golpes + deflectores X en diagonal)
  [
    "23455432",
    "1X3443X1",
    "22X22X22",
    "12211221",
    "X012210X",
    "11111111",
  ],
  // Nivel 4: Búnker Cibernético (muros X escalonados + núcleo 5 golpes)
  [
    "45433454",
    "3X5445X3",
    "23X33X32",
    "122XX221",
    "21122112",
    "X021120X",
  ],
  // Nivel 5+: Laberinto Supremo 5x
  [
    "54555545",
    "3X4554X3",
    "23X44X32",
    "X232232X",
    "12X33X21",
    "211XX112",
    "10211201",
  ],
];

const dom = {
  canvas: document.getElementById("game-canvas"),
  score: document.getElementById("score-value"),
  highScore: document.getElementById("highscore-value"),
  level: document.getElementById("level-value"),
  lives: document.getElementById("lives-value"),
  soundToggle: document.getElementById("sound-toggle"),
  pauseToggle: document.getElementById("pause-toggle"),
  overlay: document.getElementById("game-overlay"),
  overlayKicker: document.getElementById("overlay-kicker"),
  overlayTitle: document.getElementById("overlay-title"),
  overlayMessage: document.getElementById("overlay-message"),
  startBtn: document.getElementById("start-btn"),
  touchLeft: document.getElementById("touch-left"),
  touchLaunch: document.getElementById("touch-launch"),
  touchRight: document.getElementById("touch-right"),
  musicStatus: document.getElementById("music-status"),
  musicSkipBtn: document.getElementById("music-skip-btn"),
  musicFileInput: document.getElementById("music-file-input"),
  musicTrackName: document.getElementById("music-track-name"),
  musicTime: document.getElementById("music-time"),
  musicProgressFill: document.getElementById("music-progress-fill"),
};

const ctx = dom.canvas.getContext("2d");
const audio = new NeonAudio();
const musicPlayer = new LocalMomentPlayer({
  onStatusChange: (message, isWarning) => {
    if (!dom.musicStatus) return;
    dom.musicStatus.textContent = message;
    dom.musicStatus.classList.toggle("is-warning", Boolean(isWarning));
  },
  onTrackChange: (trackName) => {
    if (dom.musicTrackName) {
      dom.musicTrackName.textContent = trackName;
    }
  },
  onProgress: (percent, timeLabel) => {
    if (dom.musicProgressFill) {
      dom.musicProgressFill.style.width = `${percent}%`;
    }
    if (dom.musicTime) {
      dom.musicTime.textContent = timeLabel;
    }
  },
});

/**
 * Crea una instancia de pelota con valores por defecto.
 * @param {object} [overrides={}] Propiedades iniciales opcionales.
 * @returns {object} Pelota lista para usarse en state.balls.
 */
function createBall(overrides = {}) {
  return {
    radius: 8,
    x: LOGICAL_WIDTH / 2,
    y: LOGICAL_HEIGHT - 46,
    vx: 0,
    vy: 0,
    baseSpeed: 340,
    stuck: true,
    trail: [],
    ...overrides,
  };
}

const state = {
  mode: "menu", // 'menu' | 'playing' | 'paused' | 'gameover' | 'victory'
  score: 0,
  highScore: loadHighScore(),
  level: 1,
  lives: 3,
  lastTime: 0,
  bricksBrokenSinceDrop: 0,
  keys: { left: false, right: false },
  touchHold: { left: false, right: false },
  paddle: {
    width: 96,
    height: 14,
    x: (LOGICAL_WIDTH - 96) / 2,
    y: LOGICAL_HEIGHT - 38,
    speed: 440,
    flashTimer: 0,
  },
  balls: [createBall()],
  bricks: [],
  powerUps: [],
  particles: [],
  popups: [],
};

/**
 * Lee el récord almacenado de forma segura.
 * @returns {number} Puntuación máxima guardada.
 */
function loadHighScore() {
  try {
    const saved = Number(localStorage.getItem(STORAGE_KEY));
    return Number.isFinite(saved) && saved > 0 ? saved : 0;
  } catch {
    return 0;
  }
}

/**
 * Persiste el récord actual si supera al almacenado.
 */
function saveHighScore() {
  try {
    localStorage.setItem(STORAGE_KEY, String(state.highScore));
  } catch {
    // Ignorar errores de almacenamiento en modos privados restringidos.
  }
}

/**
 * Configura la resolución física del canvas según devicePixelRatio manteniendo dimensiones lógicas.
 */
function configureCanvasDpr() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  dom.canvas.width = LOGICAL_WIDTH * dpr;
  dom.canvas.height = LOGICAL_HEIGHT * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

/**
 * Construye los bloques según la matriz del nivel actual (1-5 golpes y estructuras X irrompibles).
 * @param {number} level Número de nivel actual.
 * @returns {Array<object>} Lista de bloques activos.
 */
function createBricksForLevel(level) {
  const layout = LEVEL_LAYOUTS[(level - 1) % LEVEL_LAYOUTS.length];
  const cols = layout[0].length;
  const sideMargin = 22;
  const gap = 8;
  const topOffset = 58;
  const brickWidth = (LOGICAL_WIDTH - sideMargin * 2 - gap * (cols - 1)) / cols;
  const brickHeight = 20;
  const bricks = [];

  for (let row = 0; row < layout.length; row++) {
    const palette = NEON_PALETTE[row % NEON_PALETTE.length];
    for (let col = 0; col < cols; col++) {
      const cell = layout[row][col];
      if (cell === "0") continue;

      const unbreakable = cell === "X";
      const parsedHits = Number(cell);
      const hits = unbreakable ? Infinity : Math.max(1, Math.min(5, parsedHits || 1));

      bricks.push({
        x: sideMargin + col * (brickWidth + gap),
        y: topOffset + row * (brickHeight + gap),
        width: brickWidth,
        height: brickHeight,
        color: unbreakable ? "#1c2540" : palette.fill,
        glow: unbreakable ? "rgba(148, 179, 224, 0.55)" : palette.glow,
        points: unbreakable ? 0 : palette.points * hits,
        hits,
        maxHits: hits,
        unbreakable,
        flashTimer: 0,
        alive: true,
      });
    }
  }
  return bricks;
}

/**
 * Genera partículas luminosas neón en el punto indicado.
 * @param {number} x Coordenada X de origen.
 * @param {number} y Coordenada Y de origen.
 * @param {string} color Color CSS neón.
 * @param {number} count Cantidad de chispas.
 */
function spawnParticles(x, y, color, count = 14) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 70 + Math.random() * 190;
    state.particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: 2 + Math.random() * 3,
      alpha: 1,
      decay: 1.5 + Math.random() * 1.4,
      color,
    });
  }
}

/**
 * Crea un texto flotante breve con los puntos obtenidos.
 * @param {number} x Coordenada X del centro del bloque.
 * @param {number} y Coordenada Y del bloque.
 * @param {string} text Texto a mostrar.
 * @param {string} color Color neón del texto.
 */
function spawnScorePopup(x, y, text, color) {
  state.popups.push({
    x,
    y,
    text,
    color,
    alpha: 1,
    vy: -42,
  });
}

/**
 * Restablece la posición de la paleta y deja una única pelota adherida encima.
 */
function resetPaddleAndBall() {
  const { paddle } = state;
  paddle.x = (LOGICAL_WIDTH - paddle.width) / 2;
  paddle.flashTimer = 0;
  state.powerUps = [];
  const ball = createBall();
  state.balls = [ball];
  syncBallToPaddle(ball);
}

/**
 * Mantiene centrada sobre la paleta la pelota adherida indicada.
 * @param {object} ball Pelota a alinear.
 */
function syncBallToPaddle(ball) {
  const { paddle } = state;
  ball.x = paddle.x + paddle.width / 2;
  ball.y = paddle.y - ball.radius - 1;
}

/**
 * Indica si existe alguna pelota adherida a la paleta esperando lanzamiento.
 * @returns {boolean} True si hay al menos una pelota adherida.
 */
function hasStuckBall() {
  return state.balls.some((ball) => ball.stuck);
}

/**
 * Inicia una nueva partida desde el nivel 1.
 */
function startNewGame() {
  state.score = 0;
  state.level = 1;
  state.lives = 3;
  state.bricksBrokenSinceDrop = 0;
  state.particles = [];
  state.popups = [];
  state.powerUps = [];
  state.bricks = createBricksForLevel(state.level);
  resetPaddleAndBall();
  setMode("playing");
  updateHud();
}

/**
 * Lanza las pelotas adheridas a la paleta con un ligero ángulo aleatorio.
 */
function launchBall() {
  if (state.mode !== "playing" || !hasStuckBall()) return;
  audio.ensureContext();
  for (const ball of state.balls) {
    if (!ball.stuck) continue;
    const speed = Math.min(ball.baseSpeed + (state.level - 1) * 26, 520);
    const angle = (Math.random() * 0.5 - 0.25) * Math.PI;
    ball.vx = speed * Math.sin(angle);
    ball.vy = -speed * Math.cos(angle);
    ball.stuck = false;
  }
  audio.playPaddle();
  musicPlayer.triggerMoment("choque");
}

/**
 * Cambia el estado visible del juego y actualiza el overlay y botones del HUD.
 * @param {"menu"|"playing"|"paused"|"gameover"|"victory"} nextMode Nuevo estado.
 */
function setMode(nextMode) {
  state.mode = nextMode;
  dom.pauseToggle.disabled = nextMode !== "playing" && nextMode !== "paused";
  dom.pauseToggle.textContent = nextMode === "paused" ? "Reanudar" : "Pausa";

  if (nextMode === "playing") {
    dom.overlay.classList.add("is-hidden");
    return;
  }

  musicPlayer.pause();
  dom.overlay.classList.remove("is-hidden");

  if (nextMode === "paused") {
    dom.overlayKicker.textContent = "EN PAUSA";
    dom.overlayTitle.textContent = "JUEGO PAUSADO";
    dom.overlayMessage.textContent = "Pulsa Continuar o presiona P / Esc para seguir jugando.";
    dom.startBtn.textContent = "Continuar";
  } else if (nextMode === "gameover") {
    dom.overlayKicker.textContent = "SIN VIDAS";
    dom.overlayTitle.textContent = "GAME OVER";
    dom.overlayMessage.textContent = `Puntuación final: ${state.score} pts. ¿Listo para otro intento?`;
    dom.startBtn.textContent = "Reintentar";
  } else if (nextMode === "victory") {
    dom.overlayKicker.textContent = "SECTOR DESPEJADO";
    dom.overlayTitle.textContent = "¡VICTORIA NEÓN!";
    dom.overlayMessage.textContent = `Completaste el nivel ${state.level} con ${state.score} pts.`;
    dom.startBtn.textContent = "Siguiente Nivel";
  }
}

/**
 * Alterna entre pausa y juego activo.
 */
function togglePause() {
  if (state.mode === "playing") {
    setMode("paused");
  } else if (state.mode === "paused") {
    setMode("playing");
  }
}

/**
 * Sincroniza los contadores del HUD y actualiza el récord si corresponde.
 */
function updateHud() {
  if (state.score > state.highScore) {
    state.highScore = state.score;
    saveHighScore();
  }
  dom.score.textContent = String(state.score);
  dom.highScore.textContent = String(state.highScore);
  dom.level.textContent = String(state.level);
  dom.lives.textContent = String(state.lives);
}

/**
 * Limita la posición horizontal de la paleta dentro de los bordes del tablero.
 * @param {number} targetX Posición X deseada.
 */
function movePaddleTo(targetX) {
  const maxX = LOGICAL_WIDTH - state.paddle.width;
  state.paddle.x = Math.max(0, Math.min(maxX, targetX));
  for (const ball of state.balls) {
    if (ball.stuck) {
      syncBallToPaddle(ball);
    }
  }
}

/**
 * Convierte la coordenada X de un evento de puntero al sistema lógico del canvas.
 * @param {PointerEvent} event Evento del puntero.
 * @returns {number} Coordenada X lógica.
 */
function pointerToLogicalX(event) {
  const rect = dom.canvas.getBoundingClientRect();
  if (rect.width === 0) return LOGICAL_WIDTH / 2;
  return ((event.clientX - rect.left) / rect.width) * LOGICAL_WIDTH;
}

/**
 * Actualiza efectos visuales (partículas, textos flotantes y destello de paleta).
 * @param {number} dt Delta de tiempo en segundos.
 */
function updateEffects(dt) {
  if (state.paddle.flashTimer > 0) {
    state.paddle.flashTimer = Math.max(0, state.paddle.flashTimer - dt);
  }

  for (const brick of state.bricks) {
    if (brick.flashTimer > 0) {
      brick.flashTimer = Math.max(0, brick.flashTimer - dt);
    }
  }

  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.98;
    p.vy *= 0.98;
    p.alpha -= p.decay * dt;
    if (p.alpha <= 0) {
      state.particles.splice(i, 1);
    }
  }

  for (let i = state.popups.length - 1; i >= 0; i--) {
    const pop = state.popups[i];
    pop.y += pop.vy * dt;
    pop.alpha -= 1.4 * dt;
    if (pop.alpha <= 0) {
      state.popups.splice(i, 1);
    }
  }
}

/**
 * Genera una cápsula multiplicadora (x2 o x3) desde la posición de un bloque destruido.
 * @param {number} x Coordenada X central.
 * @param {number} y Coordenada Y central.
 */
function spawnMultiplierPowerUp(x, y) {
  const isTriple = Math.random() < 0.3;
  const factor = isTriple ? 3 : 2;
  const width = 40;
  const height = 18;
  state.powerUps.push({
    x: Math.max(8, Math.min(LOGICAL_WIDTH - width - 8, x - width / 2)),
    y: y - height / 2,
    width,
    height,
    vy: POWERUP_FALL_SPEED,
    factor,
    label: `×${factor}`,
    color: isTriple ? "#ff2bd6" : "#8cff2e",
  });
}

/**
 * Multiplica las pelotas activas según el factor capturado, respetando MAX_BALLS.
 * @param {number} factor Multiplicador (2 o 3).
 */
function applyMultiplier(factor) {
  if (hasStuckBall()) {
    launchBall();
  }

  const baseBalls = [...state.balls];
  const newBalls = [];

  for (const source of baseBalls) {
    if (state.balls.length + newBalls.length >= MAX_BALLS) break;
    const speed = Math.hypot(source.vx, source.vy) || source.baseSpeed;
    const baseAngle = Math.atan2(source.vx, -source.vy);
    const offsets = factor === 3 ? [-0.36, 0.36] : [source.vx >= 0 ? -0.32 : 0.32];

    for (const deltaAngle of offsets) {
      if (state.balls.length + newBalls.length >= MAX_BALLS) break;
      const angle = baseAngle + deltaAngle;
      newBalls.push(
        createBall({
          x: source.x,
          y: source.y,
          vx: speed * Math.sin(angle),
          vy: -Math.abs(speed * Math.cos(angle)) || -speed * 0.7,
          stuck: false,
          trail: [],
        })
      );
    }
  }

  state.balls.push(...newBalls);
  audio.playPowerUp();
  musicPlayer.triggerMoment("punto");
  const { paddle } = state;
  spawnParticles(paddle.x + paddle.width / 2, paddle.y, factor === 3 ? "#ff2bd6" : "#8cff2e", 18);
  spawnScorePopup(
    paddle.x + paddle.width / 2,
    paddle.y - 16,
    `¡PELOTAS ×${factor}!`,
    factor === 3 ? "#ff2bd6" : "#8cff2e"
  );
}

/**
 * Actualiza caída y recolección de cápsulas multiplicadoras contra la paleta.
 * @param {number} dt Delta de tiempo en segundos.
 */
function updatePowerUps(dt) {
  const { paddle } = state;
  for (let i = state.powerUps.length - 1; i >= 0; i--) {
    const cap = state.powerUps[i];
    cap.y += cap.vy * dt;

    const overlapsX = cap.x + cap.width >= paddle.x && cap.x <= paddle.x + paddle.width;
    const overlapsY = cap.y + cap.height >= paddle.y && cap.y <= paddle.y + paddle.height;

    if (overlapsX && overlapsY) {
      state.powerUps.splice(i, 1);
      applyMultiplier(cap.factor);
      continue;
    }

    if (cap.y > LOGICAL_HEIGHT + 24) {
      state.powerUps.splice(i, 1);
    }
  }
}

/**
 * Actualiza físicas de paleta, cápsulas, pelotas, colisiones y efectos para el frame actual.
 * @param {number} dt Delta de tiempo en segundos.
 */
function update(dt) {
  if (state.mode !== "playing") return;

  updateEffects(dt);

  const { paddle } = state;
  const moveLeft = state.keys.left || state.touchHold.left;
  const moveRight = state.keys.right || state.touchHold.right;

  if (moveLeft && !moveRight) {
    movePaddleTo(paddle.x - paddle.speed * dt);
  } else if (moveRight && !moveLeft) {
    movePaddleTo(paddle.x + paddle.speed * dt);
  }

  updatePowerUps(dt);

  for (let i = state.balls.length - 1; i >= 0; i--) {
    const ball = state.balls[i];
    if (ball.stuck) {
      syncBallToPaddle(ball);
      continue;
    }

    ball.trail.push({ x: ball.x, y: ball.y });
    if (ball.trail.length > 9) {
      ball.trail.shift();
    }

    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;

    const alive = handleWallCollisions(ball, i);
    if (!alive) continue;

    handlePaddleCollision(ball);
    handleBrickCollisions(ball);
  }
}

/**
 * Resuelve rebotes contra paredes y elimina la pelota si cae por debajo del tablero.
 * @param {object} ball Pelota evaluada.
 * @param {number} index Índice en state.balls.
 * @returns {boolean} True si la pelota sigue en juego.
 */
function handleWallCollisions(ball, index) {
  if (ball.x - ball.radius <= 0) {
    ball.x = ball.radius;
    ball.vx = Math.abs(ball.vx);
    audio.playWall();
    musicPlayer.triggerMoment("choque");
  } else if (ball.x + ball.radius >= LOGICAL_WIDTH) {
    ball.x = LOGICAL_WIDTH - ball.radius;
    ball.vx = -Math.abs(ball.vx);
    audio.playWall();
    musicPlayer.triggerMoment("choque");
  }

  if (ball.y - ball.radius <= 0) {
    ball.y = ball.radius;
    ball.vy = Math.abs(ball.vy);
    audio.playWall();
    musicPlayer.triggerMoment("choque");
  }

  if (ball.y - ball.radius > LOGICAL_HEIGHT) {
    state.balls.splice(index, 1);
    if (state.balls.length === 0) {
      state.lives -= 1;
      updateHud();
      if (state.lives <= 0) {
        audio.playGameOver();
        setMode("gameover");
      } else {
        audio.playLoseLife();
        musicPlayer.pause();
        resetPaddleAndBall();
      }
    }
    return false;
  }

  return true;
}

/**
 * Calcula rebote dinámico según el punto de impacto relativo al centro de la paleta.
 * @param {object} ball Pelota evaluada.
 */
function handlePaddleCollision(ball) {
  const { paddle } = state;
  if (ball.vy <= 0) return;

  const overlapsX = ball.x + ball.radius >= paddle.x && ball.x - ball.radius <= paddle.x + paddle.width;
  const overlapsY = ball.y + ball.radius >= paddle.y && ball.y - ball.radius <= paddle.y + paddle.height;

  if (!overlapsX || !overlapsY) return;

  const paddleCenter = paddle.x + paddle.width / 2;
  const normalizedHit = Math.max(-1, Math.min(1, (ball.x - paddleCenter) / (paddle.width / 2)));
  const maxBounceAngle = Math.PI / 3;
  const bounceAngle = normalizedHit * maxBounceAngle;
  const speed = Math.hypot(ball.vx, ball.vy);

  ball.vx = speed * Math.sin(bounceAngle);
  ball.vy = -speed * Math.cos(bounceAngle);
  ball.y = paddle.y - ball.radius;
  paddle.flashTimer = 0.14;
  spawnParticles(ball.x, paddle.y, "#00f5ff", 6);
  audio.playPaddle();
  musicPlayer.triggerMoment("choque");
}

/**
 * Evita ángulos casi horizontales para impedir bucles infinitos entre estructuras irrompibles.
 * @param {object} ball Pelota a ajustar.
 */
function ensureVerticalComponent(ball) {
  const minVy = 70;
  if (Math.abs(ball.vy) >= minVy) return;
  const speed = Math.hypot(ball.vx, ball.vy) || ball.baseSpeed;
  const signY = ball.vy >= 0 ? 1 : -1;
  const signX = ball.vx >= 0 ? 1 : -1;
  ball.vy = signY * minVy;
  ball.vx = signX * Math.sqrt(Math.max(0, speed * speed - minVy * minVy));
}

/**
 * Detecta colisión círculo-rectángulo contra bloques activos y estructuras irrompibles.
 * @param {object} ball Pelota evaluada.
 */
function handleBrickCollisions(ball) {
  const { bricks } = state;

  for (const brick of bricks) {
    if (!brick.alive) continue;

    const closestX = Math.max(brick.x, Math.min(ball.x, brick.x + brick.width));
    const closestY = Math.max(brick.y, Math.min(ball.y, brick.y + brick.height));
    const dx = ball.x - closestX;
    const dy = ball.y - closestY;

    if (dx * dx + dy * dy > ball.radius * ball.radius) continue;

    const overlapLeft = ball.x + ball.radius - brick.x;
    const overlapRight = brick.x + brick.width - (ball.x - ball.radius);
    const overlapTop = ball.y + ball.radius - brick.y;
    const overlapBottom = brick.y + brick.height - (ball.y - ball.radius);
    const minOverlapX = Math.min(overlapLeft, overlapRight);
    const minOverlapY = Math.min(overlapTop, overlapBottom);

    if (minOverlapX < minOverlapY) {
      ball.vx = -ball.vx;
      ball.x += ball.vx > 0 ? 1 : -1;
    } else {
      ball.vy = -ball.vy;
      ball.y += ball.vy > 0 ? 1 : -1;
    }
    ensureVerticalComponent(ball);

    const centerX = brick.x + brick.width / 2;
    const centerY = brick.y + brick.height / 2;

    if (brick.unbreakable) {
      brick.flashTimer = 0.14;
      spawnParticles(closestX, closestY, "#9fb8e3", 6);
      audio.playMetal();
      musicPlayer.triggerMoment("choque");
      break;
    }

    brick.hits -= 1;

    if (brick.hits <= 0) {
      brick.alive = false;
      state.score += brick.points;
      state.bricksBrokenSinceDrop += 1;
      updateHud();
      spawnParticles(centerX, centerY, brick.color, 16);
      spawnScorePopup(centerX, centerY, `+${brick.points}`, brick.color);
      audio.playBrick(true);
      musicPlayer.triggerMoment("punto");

      if (
        state.bricksBrokenSinceDrop >= GUARANTEED_DROP_EVERY ||
        Math.random() < POWERUP_DROP_CHANCE
      ) {
        state.bricksBrokenSinceDrop = 0;
        spawnMultiplierPowerUp(centerX, centerY);
      }
    } else {
      brick.flashTimer = 0.1;
      spawnParticles(closestX, closestY, "#ffffff", 8);
      audio.playBrick(false);
      musicPlayer.triggerMoment("choque");
    }
    break;
  }

  const anyBreakableAlive = bricks.some((brick) => brick.alive && !brick.unbreakable);
  if (!anyBreakableAlive) {
    audio.playLevelClear();
    setMode("victory");
  }
}

/**
 * Renderiza el fondo de rejilla, bloques, cápsulas, partículas, paleta, pelotas y puntajes.
 */
function render() {
  ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  drawBackdropGrid();
  drawBricks();
  drawPowerUps();
  drawParticles();
  drawPaddle();
  drawBalls();
  drawPopups();
  drawBallCountBadge();
}

/**
 * Dibuja líneas sutiles de rejilla arcade dentro del lienzo.
 */
function drawBackdropGrid() {
  ctx.save();
  ctx.strokeStyle = "rgba(0, 245, 255, 0.05)";
  ctx.lineWidth = 1;
  const step = 32;

  for (let x = step; x < LOGICAL_WIDTH; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, LOGICAL_HEIGHT);
    ctx.stroke();
  }
  for (let y = step; y < LOGICAL_HEIGHT; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(LOGICAL_WIDTH, y);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Dibuja estructuras irrompibles de acero neón y bloques rompibles con su contador de golpes (2-5).
 */
function drawBricks() {
  ctx.save();
  ctx.font = "700 11px 'Orbitron', 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (const brick of state.bricks) {
    if (!brick.alive) continue;

    if (brick.unbreakable) {
      const flashing = brick.flashTimer > 0;
      ctx.shadowColor = flashing ? "rgba(255, 255, 255, 0.9)" : brick.glow;
      ctx.shadowBlur = flashing ? 14 : 8;
      ctx.fillStyle = flashing ? "#33446e" : brick.color;
      ctx.beginPath();
      ctx.roundRect(brick.x, brick.y, brick.width, brick.height, 4);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.strokeStyle = flashing ? "#ffffff" : "#9bb4db";
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.strokeStyle = "rgba(155, 180, 219, 0.35)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(brick.x + 6, brick.y + brick.height - 4);
      ctx.lineTo(brick.x + brick.width - 6, brick.y + 4);
      ctx.stroke();
      continue;
    }

    ctx.shadowColor = brick.glow;
    ctx.shadowBlur = brick.hits > 1 ? 15 : 11;
    ctx.fillStyle = brick.flashTimer > 0 ? "#ffffff" : brick.color;
    ctx.beginPath();
    ctx.roundRect(brick.x, brick.y, brick.width, brick.height, 5);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
    ctx.fillRect(brick.x + 4, brick.y + 3, brick.width - 8, 3);

    if (brick.hits > 1) {
      ctx.strokeStyle = ARMOR_BORDERS[brick.hits] || "#ffffff";
      ctx.lineWidth = brick.hits >= 4 ? 2.2 : 1.6;
      ctx.beginPath();
      ctx.roundRect(brick.x + 1.5, brick.y + 1.5, brick.width - 3, brick.height - 3, 4);
      ctx.stroke();

      ctx.fillStyle = "rgba(5, 8, 22, 0.65)";
      ctx.beginPath();
      ctx.arc(brick.x + brick.width / 2, brick.y + brick.height / 2 + 1, 7.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      ctx.fillText(String(brick.hits), brick.x + brick.width / 2, brick.y + brick.height / 2 + 1.5);
    }
  }
  ctx.restore();
}

/**
 * Dibuja todas las partículas activas con desvanecimiento neón.
 */
function drawParticles() {
  ctx.save();
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.alpha);
    ctx.shadowColor = p.color;
    ctx.shadowBlur = 10;
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.restore();
}

/**
 * Dibuja la paleta neón cian del jugador con destello al golpear.
 */
function drawPaddle() {
  const { paddle } = state;
  const isFlashing = paddle.flashTimer > 0;
  ctx.save();
  ctx.shadowColor = isFlashing ? "rgba(255, 255, 255, 0.95)" : "rgba(0, 245, 255, 0.9)";
  ctx.shadowBlur = isFlashing ? 22 : 16;
  ctx.fillStyle = isFlashing ? "#b5ffff" : "#00f5ff";
  ctx.beginPath();
  ctx.roundRect(paddle.x, paddle.y, paddle.width, paddle.height, 7);
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(paddle.x + 8, paddle.y + 3, paddle.width - 16, 3);
  ctx.restore();
}

/**
 * Dibuja las cápsulas multiplicadoras neón que caen por el tablero.
 */
function drawPowerUps() {
  ctx.save();
  ctx.font = "700 12px 'Orbitron', 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (const cap of state.powerUps) {
    ctx.shadowColor = cap.color;
    ctx.shadowBlur = 14;
    ctx.fillStyle = "rgba(8, 12, 30, 0.92)";
    ctx.strokeStyle = cap.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(cap.x, cap.y, cap.width, cap.height, 9);
    ctx.fill();
    ctx.stroke();

    ctx.shadowBlur = 6;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(cap.label, cap.x + cap.width / 2, cap.y + cap.height / 2 + 0.5);
  }
  ctx.restore();
}

/**
 * Dibuja la estela y el brillo de todas las pelotas activas.
 */
function drawBalls() {
  ctx.save();

  for (const ball of state.balls) {
    for (let i = 0; i < ball.trail.length; i++) {
      const point = ball.trail[i];
      const ratio = (i + 1) / (ball.trail.length + 1);
      ctx.fillStyle = `rgba(255, 43, 214, ${ratio * 0.35})`;
      ctx.beginPath();
      ctx.arc(point.x, point.y, ball.radius * ratio * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.shadowColor = "rgba(255, 43, 214, 0.95)";
    ctx.shadowBlur = 16;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Muestra un indicador discreto cuando hay múltiples pelotas activas.
 */
function drawBallCountBadge() {
  if (state.balls.length <= 1) return;
  ctx.save();
  ctx.font = "700 11px 'Orbitron', 'Segoe UI', sans-serif";
  ctx.textAlign = "right";
  ctx.shadowColor = "rgba(140, 255, 46, 0.9)";
  ctx.shadowBlur = 10;
  ctx.fillStyle = "#8cff2e";
  ctx.fillText(`PELOTAS ×${state.balls.length}`, LOGICAL_WIDTH - 14, 24);
  ctx.restore();
}

/**
 * Dibuja los puntos flotantes al romper un bloque.
 */
function drawPopups() {
  ctx.save();
  ctx.font = "700 13px 'Orbitron', 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  for (const pop of state.popups) {
    ctx.globalAlpha = Math.max(0, pop.alpha);
    ctx.shadowColor = pop.color;
    ctx.shadowBlur = 8;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(pop.text, pop.x, pop.y);
  }
  ctx.restore();
}

/**
 * Bucle principal sincronizado con requestAnimationFrame.
 * @param {number} timestamp Marca temporal del navegador en milisegundos.
 */
function gameLoop(timestamp) {
  if (!state.lastTime) {
    state.lastTime = timestamp;
  }
  const dt = Math.min((timestamp - state.lastTime) / 1000, 0.033);
  state.lastTime = timestamp;

  update(dt);
  render();
  requestAnimationFrame(gameLoop);
}

/**
 * Actualiza el texto y estado accesible del botón de sonido.
 */
function syncSoundButton() {
  dom.soundToggle.setAttribute("aria-pressed", String(audio.enabled));
  dom.soundToggle.textContent = audio.enabled ? "Sonido: ON" : "Sonido: OFF";
}

/**
 * Enlaza controles de teclado, puntero sobre canvas, sonido y barra táctil móvil.
 */
function bindEvents() {
  dom.startBtn.addEventListener("click", () => {
    audio.ensureContext();
    if (state.mode === "paused") {
      setMode("playing");
    } else if (state.mode === "victory") {
      state.level += 1;
      state.particles = [];
      state.popups = [];
      state.bricks = createBricksForLevel(state.level);
      resetPaddleAndBall();
      setMode("playing");
      updateHud();
    } else {
      startNewGame();
    }
  });

  dom.pauseToggle.addEventListener("click", togglePause);

  dom.soundToggle.addEventListener("click", () => {
    const isEnabled = audio.toggle();
    musicPlayer.setEnabled(isEnabled);
    syncSoundButton();
  });

  if (dom.musicFileInput) {
    dom.musicFileInput.addEventListener("change", (event) => {
      const loaded = musicPlayer.loadFiles(event.target.files);
      if (dom.musicSkipBtn) {
        dom.musicSkipBtn.disabled = !loaded;
      }
      event.target.value = "";
    });
  }

  if (dom.musicSkipBtn) {
    dom.musicSkipBtn.addEventListener("click", () => {
      musicPlayer.skipMoment();
    });
  }

  window.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    if (event.key === "ArrowLeft" || key === "a") {
      state.keys.left = true;
    } else if (event.key === "ArrowRight" || key === "d") {
      state.keys.right = true;
    } else if (event.key === " " || event.key === "Enter") {
      if (state.mode === "playing" && hasStuckBall()) {
        event.preventDefault();
        launchBall();
      }
    } else if (key === "p" || event.key === "Escape") {
      if (state.mode === "playing" || state.mode === "paused") {
        togglePause();
      }
    }
  });

  window.addEventListener("keyup", (event) => {
    const key = event.key.toLowerCase();
    if (event.key === "ArrowLeft" || key === "a") {
      state.keys.left = false;
    } else if (event.key === "ArrowRight" || key === "d") {
      state.keys.right = false;
    }
  });

  dom.canvas.addEventListener("pointermove", (event) => {
    if (state.mode !== "playing") return;
    const x = pointerToLogicalX(event);
    movePaddleTo(x - state.paddle.width / 2);
  });

  dom.canvas.addEventListener("pointerdown", (event) => {
    if (state.mode !== "playing") return;
    const x = pointerToLogicalX(event);
    movePaddleTo(x - state.paddle.width / 2);
    if (hasStuckBall()) {
      launchBall();
    }
  });

  const bindHoldButton = (button, direction) => {
    const setHeld = (isHeld) => {
      state.touchHold[direction] = isHeld;
    };
    button.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      setHeld(true);
    });
    button.addEventListener("pointerup", () => setHeld(false));
    button.addEventListener("pointerleave", () => setHeld(false));
    button.addEventListener("pointercancel", () => setHeld(false));
  };

  bindHoldButton(dom.touchLeft, "left");
  bindHoldButton(dom.touchRight, "right");
  dom.touchLaunch.addEventListener("click", launchBall);

  window.addEventListener("resize", configureCanvasDpr);
}

/**
 * Inicializa el lienzo, carga el nivel inicial y arranca el bucle de renderizado.
 */
function init() {
  configureCanvasDpr();
  state.bricks = createBricksForLevel(state.level);
  resetPaddleAndBall();
  updateHud();
  syncSoundButton();
  bindEvents();
  requestAnimationFrame(gameLoop);
}

init();
