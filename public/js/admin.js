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
const joinUrlEl = document.getElementById('join-url');
const playerCountEl = document.getElementById('player-count');
const gamePlayerCount = document.getElementById('game-player-count');
const gameRoomCode = document.getElementById('game-room-code');
const scoreEl = document.getElementById('score');
const levelEl = document.getElementById('level');
const linesEl = document.getElementById('lines');
const finalScoreEl = document.getElementById('final-score');
const timerBar = document.getElementById('timer-bar');

// Canvas setup
const boardCanvas = document.getElementById('board-canvas');
const boardCtx = boardCanvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');

const COLS = 10;
const ROWS = 20;
const CELL_SIZE = boardCanvas.width / COLS;

let currentRoomCode = '';
let playerCount = 0;
let timerAnimation = null;

// Colors
const GRID_COLOR = '#1e1a14';
const GRID_LINE_COLOR = '#2e2820';
const GHOST_ALPHA = 0.25;

// --- Lobby ---
btnCreate.addEventListener('click', () => {
  socket.emit('create_room');
});

socket.on('room_created', async ({ roomCode }) => {
  currentRoomCode = roomCode;
  roomCodeEl.textContent = roomCode;
  roomInfo.classList.remove('hidden');
  btnCreate.classList.add('hidden');

  // Fetch QR code
  try {
    const res = await fetch(`/api/qr/${roomCode}`);
    const data = await res.json();
    qrCodeImg.src = data.qr;
    joinUrlEl.textContent = data.url;
  } catch (e) {
    console.error('QR fetch failed:', e);
  }
});

socket.on('player_joined', ({ playerCount: count, playerName }) => {
  playerCount = count;
  playerCountEl.textContent = `Players: ${count}`;
  gamePlayerCount.textContent = count;
});

socket.on('player_left', ({ playerCount: count }) => {
  playerCount = count;
  playerCountEl.textContent = `Players: ${count}`;
  gamePlayerCount.textContent = count;
});

btnStart.addEventListener('click', () => {
  socket.emit('start_game');
});

// --- Game ---
socket.on('game_started', (state) => {
  lobby.classList.add('hidden');
  gameScreen.classList.remove('hidden');
  gameOverOverlay.classList.add('hidden');
  gameRoomCode.textContent = currentRoomCode;
  btnBabel.classList.remove('activated');
  renderState(state);
});

socket.on('game_state', (state) => {
  renderState(state);
});

socket.on('vote_update', ({ votes }) => {
  updateVoteBars(votes);
});

socket.on('vote_resolved', ({ action, tally }) => {
  if (tally) updateVoteBars(tally);
  // Flash the winning action
  setTimeout(() => {
    updateVoteBars({ left: 0, right: 0, down: 0, rotateCW: 0, rotateCCW: 0 });
  }, 300);
});

socket.on('cycle_start', ({ duration }) => {
  startTimer(duration);
});

socket.on('game_over', ({ score }) => {
  gameOverOverlay.classList.remove('hidden');
  finalScoreEl.textContent = score;
});

socket.on('babel_triggered', () => {
  btnBabel.classList.add('activated');
  btnBabel.textContent = 'BABEL ACTIVE';
});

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

function startTimer(duration) {
  if (timerAnimation) cancelAnimationFrame(timerAnimation);
  const start = Date.now();

  function tick() {
    const elapsed = Date.now() - start;
    const remaining = Math.max(0, 1 - elapsed / duration);
    timerBar.style.width = `${remaining * 100}%`;
    timerBar.style.transition = 'none';
    if (remaining > 0) {
      timerAnimation = requestAnimationFrame(tick);
    }
  }
  tick();
}
