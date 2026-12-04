/**
 * Neon Breakout — Audio arcade (Web Audio API) y reproductor local por momentos.
 */

const MOMENT_BURST_MS = 2600;

/**
 * Formatea segundos en formato MM:SS.
 * @param {number} seconds Tiempo en segundos.
 * @returns {string} Tiempo formateado.
 */
function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
}

/**
 * Controla la reproducción de archivos de audio locales (MP3/WAV/OGG) en fragmentos
 * cada vez que la pelota choca o el jugador suma puntos.
 */
export class LocalMomentPlayer {
  /**
   * @param {object} [options] Callbacks de interfaz.
   * @param {function(string, boolean): void} [options.onStatusChange] Estado textual y alerta.
   * @param {function(string): void} [options.onTrackChange] Nombre de la pista actual.
   * @param {function(number, string): void} [options.onProgress] Porcentaje (0-100) y tiempo MM:SS.
   */
  constructor({ onStatusChange, onTrackChange, onProgress } = {}) {
    this.onStatusChange = onStatusChange;
    this.onTrackChange = onTrackChange;
    this.onProgress = onProgress;

    this.audio = new Audio();
    this.audio.preload = "auto";
    this.audio.volume = 0.85;

    this.tracks = [];
    this.currentIndex = 0;
    this.enabled = true;
    this.burstTimer = null;

    this.bindAudioEvents();
  }

  /**
   * Enlaza eventos nativos del elemento Audio para progreso y fin de pista.
   */
  bindAudioEvents() {
    this.audio.addEventListener("timeupdate", () => this.emitProgress());
    this.audio.addEventListener("loadedmetadata", () => this.emitProgress());
    this.audio.addEventListener("ended", () => {
      if (this.tracks.length > 1) {
        this.selectTrack((this.currentIndex + 1) % this.tracks.length, false);
      } else {
        this.audio.currentTime = 0;
        this.pause();
      }
      this.emitProgress();
    });
    this.audio.addEventListener("error", () => {
      this.emitStatus("No se pudo leer este archivo de audio.", true);
    });
  }

  /**
   * Emite el estado actual hacia la UI.
   * @param {string} message Texto de estado.
   * @param {boolean} [isWarning=false] Indica si es aviso.
   */
  emitStatus(message, isWarning = false) {
    if (typeof this.onStatusChange === "function") {
      this.onStatusChange(message, isWarning);
    }
  }

  /**
   * Emite porcentaje y reloj de progreso de la pista activa.
   */
  emitProgress() {
    if (typeof this.onProgress !== "function") return;
    const duration = this.audio.duration;
    const current = this.audio.currentTime || 0;
    const percent = Number.isFinite(duration) && duration > 0 ? (current / duration) * 100 : 0;
    const label = `${formatTime(current)} / ${formatTime(duration)}`;
    this.onProgress(Math.min(100, Math.max(0, percent)), label);
  }

  /**
   * Carga uno o varios archivos seleccionados por el usuario liberando URLs previas.
   * @param {FileList|Array<File>} fileList Lista de archivos de audio.
   * @returns {boolean} True si se cargó al menos un archivo válido.
   */
  loadFiles(fileList) {
    const files = Array.from(fileList || []).filter(
      (file) => file && (file.type.startsWith("audio/") || /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(file.name))
    );

    if (files.length === 0) {
      this.emitStatus("Selecciona archivos de audio válidos (.mp3, .wav, .ogg).", true);
      return false;
    }

    this.pause();
    for (const track of this.tracks) {
      URL.revokeObjectURL(track.url);
    }

    this.tracks = files.map((file) => ({
      name: file.name.replace(/\.[^/.]+$/, ""),
      url: URL.createObjectURL(file),
    }));

    this.selectTrack(0, false);
    this.emitStatus(
      this.tracks.length > 1
        ? `${this.tracks.length} canciones listas: sonarán al chocar o sumar puntos.`
        : "Canción lista: sonará en cada choque o punto."
    );
    return true;
  }

  /**
   * Selecciona la pista por índice y opcionalmente inicia una ráfaga.
   * @param {number} index Índice de pista.
   * @param {boolean} [autoPlayMoment=false] Si reproduce un fragmento de inmediato.
   */
  selectTrack(index, autoPlayMoment = false) {
    if (this.tracks.length === 0) return;
    this.currentIndex = ((index % this.tracks.length) + this.tracks.length) % this.tracks.length;
    const track = this.tracks[this.currentIndex];
    this.audio.src = track.url;
    this.audio.load();
    if (typeof this.onTrackChange === "function") {
      this.onTrackChange(track.name);
    }
    this.emitProgress();
    if (autoPlayMoment && this.enabled) {
      this.triggerMoment("punto");
    }
  }

  /**
   * Indica si hay al menos una canción cargada.
   * @returns {boolean} True cuando hay pistas disponibles.
   */
  hasTracks() {
    return this.tracks.length > 0;
  }

  /**
   * Reproduce un momento breve de la canción y programa pausa automática tras la ráfaga.
   * @param {"choque"|"punto"} [reason="choque"] Evento que activó la reproducción.
   */
  triggerMoment(reason = "choque") {
    if (!this.enabled || this.tracks.length === 0) return;

    this.clearBurstTimer();
    this.audio.muted = false;

    if (this.audio.paused) {
      this.audio.play().catch(() => {
        this.emitStatus("Pulsa Iniciar o toca la pantalla para habilitar el audio.", true);
      });
    }

    this.emitStatus(
      reason === "punto" ? "Sonando momento (punto obtenido)" : "Sonando momento (choque)"
    );

    this.burstTimer = window.setTimeout(() => {
      this.pause();
    }, MOMENT_BURST_MS);
  }

  /**
   * Salta a la siguiente canción (si hay varias) o adelanta +25s dentro de la canción actual.
   */
  skipMoment() {
    if (this.tracks.length === 0) return;

    if (this.tracks.length > 1) {
      this.selectTrack(this.currentIndex + 1, true);
      return;
    }

    const duration = this.audio.duration;
    if (Number.isFinite(duration) && duration > 30) {
      const nextTime = this.audio.currentTime + 25;
      this.audio.currentTime = nextTime < duration - 5 ? nextTime : 0;
    } else {
      this.audio.currentTime = 0;
    }
    this.emitProgress();
    this.triggerMoment("punto");
  }

  /**
   * Pausa la pista conservando la posición actual.
   */
  pause() {
    this.clearBurstTimer();
    if (!this.audio.paused) {
      this.audio.pause();
    }
    if (this.enabled && this.tracks.length > 0) {
      this.emitStatus("En espera del siguiente choque o punto.");
    }
  }

  /**
   * Activa o silencia el reproductor local junto con el botón global de sonido.
   * @param {boolean} isEnabled Nuevo estado habilitado.
   */
  setEnabled(isEnabled) {
    this.enabled = isEnabled;
    this.audio.muted = !isEnabled;
    if (!this.hasTracks()) return;
    if (isEnabled) {
      this.emitStatus("Canción lista: sonará en cada choque o punto.");
    } else {
      this.pause();
      this.emitStatus("Música silenciada.");
    }
  }

  /**
   * Limpia el temporizador de pausa automática.
   */
  clearBurstTimer() {
    if (this.burstTimer !== null) {
      window.clearTimeout(this.burstTimer);
      this.burstTimer = null;
    }
  }
}

/**
 * Sintetizador de efectos de sonido retro con Web Audio API (efectos arcade).
 */
export class NeonAudio {
  /**
   * Inicializa el controlador de audio en estado habilitado por defecto.
   */
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  /**
   * Crea o reanuda el AudioContext tras una interacción del usuario.
   * @returns {AudioContext|null} Contexto activo o null si el navegador no lo soporta.
   */
  ensureContext() {
    if (!this.enabled) return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /**
   * Alterna entre sonido activado y silenciado.
   * @returns {boolean} Nuevo estado de audio habilitado.
   */
  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled) {
      this.ensureContext();
    }
    return this.enabled;
  }

  /**
   * Reproduce un tono sintetizado con envolvente exponencial.
   * @param {object} options Parámetros del tono.
   * @param {OscillatorType} options.type Forma de onda.
   * @param {number} options.startFreq Frecuencia inicial en Hz.
   * @param {number} options.endFreq Frecuencia final en Hz.
   * @param {number} options.duration Duración en segundos.
   * @param {number} [options.volume=0.14] Ganancia inicial.
   * @param {number} [options.delay=0] Retardo en segundos desde ahora.
   */
  playTone({ type, startFreq, endFreq, duration, volume = 0.14, delay = 0 }) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const startTime = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);

    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(startTime);
    osc.stop(startTime + duration);
  }

  /** Sonido agudo corto al rebotar en una pared. */
  playWall() {
    this.playTone({ type: "triangle", startFreq: 340, endFreq: 260, duration: 0.055, volume: 0.08 });
  }

  /** Sonido de rebote al impactar en la paleta. */
  playPaddle() {
    this.playTone({ type: "square", startFreq: 240, endFreq: 480, duration: 0.085, volume: 0.09 });
  }

  /**
   * Sonido al impactar un bloque (diferencia entre daño parcial y destrucción).
   * @param {boolean} destroyed Indica si el bloque fue destruido.
   */
  playBrick(destroyed) {
    if (destroyed) {
      this.playTone({ type: "sawtooth", startFreq: 520, endFreq: 920, duration: 0.11, volume: 0.09 });
    } else {
      this.playTone({ type: "triangle", startFreq: 210, endFreq: 160, duration: 0.08, volume: 0.1 });
    }
  }

  /** Sonido metálico agudo al rebotar contra una estructura irrompible. */
  playMetal() {
    this.playTone({ type: "square", startFreq: 760, endFreq: 580, duration: 0.065, volume: 0.07 });
  }

  /** Sonido descendente al perder una vida. */
  playLoseLife() {
    this.playTone({ type: "sawtooth", startFreq: 220, endFreq: 65, duration: 0.28, volume: 0.15 });
  }

  /** Sonido brillante ascendente al atrapar un multiplicador de pelotas. */
  playPowerUp() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      this.playTone({
        type: "square",
        startFreq: freq,
        endFreq: freq * 1.06,
        duration: 0.085,
        volume: 0.09,
        delay: idx * 0.045,
      });
    });
  }

  /** Fanfarria ascendente al completar un nivel. */
  playLevelClear() {
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((freq, idx) => {
      this.playTone({
        type: "triangle",
        startFreq: freq,
        endFreq: freq * 1.04,
        duration: 0.12,
        volume: 0.13,
        delay: idx * 0.075,
      });
    });
  }

  /** Secuencia descendente al finalizar la partida. */
  playGameOver() {
    const notes = [330, 261.63, 196, 130.81];
    notes.forEach((freq, idx) => {
      this.playTone({
        type: "sawtooth",
        startFreq: freq,
        endFreq: freq * 0.85,
        duration: 0.16,
        volume: 0.13,
        delay: idx * 0.11,
      });
    });
  }
}
