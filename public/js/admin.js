const socket = createSocket();

// DOM elements
const lobby = document.getElementById('lobby');
const gameScreen = document.getElementById('game-screen');
const gameOverOverlay = document.getElementById('game-over');
const btnCreate = document.getElementById('btn-create');
const btnStart = document.getElementById('btn-start');
const btnBabel = document.getElementById('btn-babel');
const btnRestart = document.getElementById('btn-restart');
const btnPlayAgain = document.getElementById('btn-play-again');
const roomInfo = document.getElementById('room-info');
const roomCodeEl = document.getElementById('room-code');
const qrCodeImg = document.getElementById('qr-code');
const gameQrCodeImg = document.getElementById('game-qr-code');
const joinUrlEl = document.getElementById('join-url');
const playerCountEl = document.getElementById('player-count');
const gamePlayerCount = document.getElementById('game-player-count');
const gameRoomCode = document.getElementById('game-room-code');
const scoreEl = document.getElementById('score');
const levelEl = document.getElementById('level');
const linesEl = document.getElementById('lines');
const finalScoreEl = document.getElementById('final-score');
const timerBar = document.getElementById('timer-bar');
const hostStatus = document.getElementById('host-status');

// Canvas setup
const boardCanvas = document.getElementById('board-canvas');
const boardCtx = boardCanvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');

const COLS = 10;
const ROWS = 20;
const CELL_SIZE = boardCanvas.width / COLS;

const HOST_SESSION_KEY = 'tetris-of-babel.host';
let hostSession = null;
try {
  hostSession = JSON.parse(sessionStorage.getItem(HOST_SESSION_KEY));
} catch {
  // Storage may be unavailable in a private browser tab.
}
let timerAnimation = null;

// Colors
const GRID_COLOR = '#1e1a14';
const GRID_LINE_COLOR = '#2e2820';
const GHOST_ALPHA = 0.25;

// --- Lobby ---
function saveHostSession(session) {
  hostSession = session;
  try {
    if (session) sessionStorage.setItem(HOST_SESSION_KEY, JSON.stringify(session));
    else sessionStorage.removeItem(HOST_SESSION_KEY);
  } catch {
    // The open tab can still reconnect using its in-memory session.
  }
}

function setRoomControlsEnabled(enabled) {
  for (const button of [btnStart, btnBabel, btnRestart, btnPlayAgain]) {
    button.disabled = !enabled;
  }
}

socket.on('connect', () => {
  if (hostSession?.roomCode && hostSession.hostToken) {
    hostStatus.textContent = 'Rejoining your room…';
    socket.emit('resume_room', hostSession);
  } else {
    hostStatus.textContent = '';
    btnCreate.disabled = false;
  }
});

socket.on('disconnect', () => {
  hostStatus.textContent = 'Reconnecting…';
  btnCreate.disabled = true;
  setRoomControlsEnabled(false);
});

socket.on('connect_error', () => {
  hostStatus.textContent = 'Connecting to the game server…';
});

btnCreate.addEventListener('click', () => {
  btnCreate.disabled = true;
  socket.emit('create_room');
});

socket.on('room_created', ({ roomCode, hostToken }) => {
  saveHostSession({ roomCode, hostToken });
  showRoom(roomCode, 0);
});

socket.on('room_resumed', ({ roomCode, playerCount, babelActive, state, votes, remainingMs, voteCycleMs }) => {
  showRoom(roomCode, playerCount);
  if (state) {
    showGame(state);
    setBabelActive(babelActive);
    updateVoteBars(votes);
    if (state.gameOver) showGameOver(state);
    else if (remainingMs > 0) startTimer(remainingMs, voteCycleMs);
  }
});

socket.on('resume_error', ({ message }) => {
  saveHostSession(null);
  hostStatus.textContent = message;
  gameOverOverlay.classList.add('hidden');
  gameScreen.classList.add('hidden');
  lobby.classList.remove('hidden');
  roomInfo.classList.add('hidden');
  btnCreate.classList.remove('hidden');
  btnCreate.disabled = false;
});

async function showRoom(roomCode, playerCount) {
  hostStatus.textContent = '';
  setRoomControlsEnabled(true);
  roomCodeEl.textContent = roomCode;
  roomInfo.classList.remove('hidden');
  btnCreate.classList.add('hidden');
  showPlayerCount({ playerCount });

  if (qrCodeImg.dataset.roomCode === roomCode && qrCodeImg.hasAttribute('src')) return;
  joinUrlEl.textContent = `${window.location.origin}/?room=${roomCode}`;
  qrCodeImg.removeAttribute('src');
  gameQrCodeImg.removeAttribute('src');
  try {
    const res = await fetch(`/api/qr/${roomCode}`);
    if (!res.ok) throw new Error(`QR request failed (${res.status})`);
    const data = await res.json();
    if (hostSession?.roomCode !== roomCode) return;
    qrCodeImg.src = data.qr;
    qrCodeImg.dataset.roomCode = roomCode;
    gameQrCodeImg.src = data.qr;
    joinUrlEl.textContent = data.url;
  } catch (e) {
    console.error('QR fetch failed:', e);
  }
}

function showPlayerCount({ playerCount }) {
  playerCountEl.textContent = `Players: ${playerCount}`;
  gamePlayerCount.textContent = playerCount;
}

socket.on('player_joined', showPlayerCount);
socket.on('player_left', showPlayerCount);

btnStart.addEventListener('click', () => {
  socket.emit('start_game');
});

// --- Game ---
function showGame(state) {
  lobby.classList.add('hidden');
  gameScreen.classList.remove('hidden');
  gameOverOverlay.classList.add('hidden');
  gameRoomCode.textContent = hostSession.roomCode;
  setBabelActive(false);
  updateVoteBars({});
  renderState(state);
}

socket.on('game_started', showGame);

socket.on('game_state', (state) => {
  renderState(state);
});

socket.on('vote_update', ({ votes }) => {
  updateVoteBars(votes);
});

socket.on('vote_resolved', ({ tally }) => {
  if (tally) updateVoteBars(tally);
});

socket.on('cycle_start', ({ duration }) => {
  updateVoteBars({});
  startTimer(duration);
});

function showGameOver({ score }) {
  gameOverOverlay.classList.remove('hidden');
  finalScoreEl.textContent = score;
}

socket.on('game_over', showGameOver);

function setBabelActive(active) {
  btnBabel.classList.toggle('activated', active);
  btnBabel.textContent = active ? 'BABEL ACTIVE' : '⚡ BABEL ⚡';
}

socket.on('babel_triggered', () => setBabelActive(true));

btnBabel.addEventListener('click', () => {
  if (!btnBabel.classList.contains('activated')) {
    socket.emit('trigger_babel');
  }
});

btnRestart.addEventListener('click', () => {
  socket.emit('restart_game');
});

btnPlayAgain.addEventListener('click', () => {
  socket.emit('restart_game');
});

// --- Rendering ---
function renderState(state) {
  if (!state) return;
  scoreEl.textContent = state.score;
  levelEl.textContent = state.level;
  linesEl.textContent = state.linesCleared;
  drawBoard(state);
  drawNextPiece(state.nextPiece);
}

function drawBoard(state) {
  const ctx = boardCtx;
  const w = boardCanvas.width;
  const h = boardCanvas.height;

  // Clear
  ctx.fillStyle = GRID_COLOR;
  ctx.fillRect(0, 0, w, h);

  // Grid lines
  ctx.strokeStyle = GRID_LINE_COLOR;
  ctx.lineWidth = 0.5;
  for (let x = 0; x <= COLS; x++) {
    ctx.beginPath();
    ctx.moveTo(x * CELL_SIZE, 0);
    ctx.lineTo(x * CELL_SIZE, h);
    ctx.stroke();
  }
  for (let y = 0; y <= ROWS; y++) {
    ctx.beginPath();
    ctx.moveTo(0, y * CELL_SIZE);
    ctx.lineTo(w, y * CELL_SIZE);
    ctx.stroke();
  }

  // Board cells
  const board = state.board;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (board[r][c]) {
        drawCell(ctx, c, r, board[r][c]);
      }
    }
  }

  // Ghost piece
  if (state.ghostPosition && state.currentPiece) {
    const ghost = state.currentPiece.shape;
    const gp = state.ghostPosition;
    ctx.globalAlpha = GHOST_ALPHA;
    for (let r = 0; r < ghost.length; r++) {
      for (let c = 0; c < ghost[r].length; c++) {
        if (ghost[r][c]) {
          drawCell(ctx, gp.x + c, gp.y + r, state.currentPiece.color);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  // Current piece
  if (state.currentPiece && state.position) {
    const shape = state.currentPiece.shape;
    const pos = state.position;
    for (let r = 0; r < shape.length; r++) {
      for (let c = 0; c < shape[r].length; c++) {
        if (shape[r][c]) {
          drawCell(ctx, pos.x + c, pos.y + r, state.currentPiece.color);
        }
      }
    }
  }
}

function drawCell(ctx, x, y, color) {
  if (y < 0) return;
  const px = x * CELL_SIZE;
  const py = y * CELL_SIZE;
  const s = CELL_SIZE;
  const inset = 1;

  // Main fill
  ctx.fillStyle = color;
  ctx.fillRect(px + inset, py + inset, s - inset * 2, s - inset * 2);

  // Highlight (top-left bevel)
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  ctx.fillRect(px + inset, py + inset, s - inset * 2, 2);
  ctx.fillRect(px + inset, py + inset, 2, s - inset * 2);

  // Shadow (bottom-right bevel)
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(px + inset, py + s - inset - 2, s - inset * 2, 2);
  ctx.fillRect(px + s - inset - 2, py + inset, 2, s - inset * 2);
}

function drawNextPiece(nextPiece) {
  if (!nextPiece) return;
  const ctx = nextCtx;
  const size = 24;
  ctx.fillStyle = GRID_COLOR;
  ctx.fillRect(0, 0, nextCanvas.width, nextCanvas.height);

  const shape = nextPiece.shape;
  const offsetX = (nextCanvas.width - shape[0].length * size) / 2;
  const offsetY = (nextCanvas.height - shape.length * size) / 2;

  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (shape[r][c]) {
        const px = offsetX + c * size;
        const py = offsetY + r * size;
        ctx.fillStyle = nextPiece.color;
        ctx.fillRect(px + 1, py + 1, size - 2, size - 2);
        ctx.fillStyle = 'rgba(255,255,255,0.2)';
        ctx.fillRect(px + 1, py + 1, size - 2, 2);
        ctx.fillRect(px + 1, py + 1, 2, size - 2);
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(px + 1, py + size - 3, size - 2, 2);
        ctx.fillRect(px + size - 3, py + 1, 2, size - 2);
      }
    }
  }
}

function updateVoteBars(votes) {
  const total = Math.max(1, Object.values(votes).reduce((a, b) => a + b, 0));
  for (const action of ['left', 'right', 'down', 'rotateCW', 'rotateCCW']) {
    const count = votes[action] || 0;
    const pct = (count / total) * 100;
    document.getElementById(`bar-${action}`).style.width = `${pct}%`;
    document.getElementById(`count-${action}`).textContent = count;
  }
}

function startTimer(remainingMs, totalMs = remainingMs) {
  if (timerAnimation) cancelAnimationFrame(timerAnimation);
  const start = Date.now();

  function tick() {
    const elapsed = Date.now() - start;
    const remaining = Math.max(0, (remainingMs - elapsed) / totalMs);
    timerBar.style.width = `${remaining * 100}%`;
    timerBar.style.transition = 'none';
    if (remaining > 0) {
      timerAnimation = requestAnimationFrame(tick);
    }
  }
  tick();
}
