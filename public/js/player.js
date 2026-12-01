const socket = createSocket();

// DOM elements
const joinScreen = document.getElementById('join-screen');
const waitingScreen = document.getElementById('waiting-screen');
const gameScreen = document.getElementById('game-screen');
const gameoverScreen = document.getElementById('gameover-screen');
const inputRoom = document.getElementById('input-room');
const inputName = document.getElementById('input-name');
const btnJoin = document.getElementById('btn-join');
const joinError = document.getElementById('join-error');
const waitingRoomCode = document.getElementById('waiting-room-code');
const languageBanner = document.getElementById('language-banner');
const timerBarPlayer = document.getElementById('timer-bar-player');
const voteFeedback = document.getElementById('vote-feedback');
const playerFinalScore = document.getElementById('player-final-score');

// Button elements
const buttons = [
  document.getElementById('btn-0'),
  document.getElementById('btn-1'),
  document.getElementById('btn-2'),
  document.getElementById('btn-3'),
  document.getElementById('btn-4')
];

// Actions and labels
const ACTIONS = ['left', 'right', 'down', 'rotateCW', 'rotateCCW'];
const DEFAULT_LABELS = {
  left: '← Left',
  right: 'Right →',
  down: '↓ Down',
  rotateCW: 'Rotate CW',
  rotateCCW: 'Rotate CCW'
};

let joinRequest = null;
let timerAnimation = null;
let shuffledActions = [];
let babelLabels = null; // set when babel is active

// Pre-fill room code from URL
const urlParams = new URLSearchParams(window.location.search);
const roomFromUrl = urlParams.get('room');
if (roomFromUrl) {
  inputRoom.value = roomFromUrl.toUpperCase();
}

// --- Join Flow ---
socket.on('connect', () => {
  if (joinRequest) socket.emit('join_room', joinRequest);
  else btnJoin.disabled = false;
});

socket.on('disconnect', () => {
  btnJoin.disabled = true;
  buttons.forEach(button => { button.disabled = true; });
});

btnJoin.addEventListener('click', attemptJoin);
inputName.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') attemptJoin();
});

function attemptJoin() {
  if (btnJoin.disabled) return;
  const roomCode = inputRoom.value.trim().toUpperCase();
  const name = inputName.value.trim();
  if (!roomCode || roomCode.length < 4) {
    showError('Enter a 4-letter room code');
    return;
  }
  if (!name) {
    showError('Enter your name');
    return;
  }
  btnJoin.disabled = true;
  joinError.classList.add('hidden');
  joinRequest = { roomCode, playerName: name };
  socket.emit('join_room', joinRequest);
}

function showScreen(active) {
  for (const screen of [joinScreen, waitingScreen, gameScreen, gameoverScreen]) {
    screen.classList.toggle('hidden', screen !== active);
  }
}

function showError(msg) {
  joinError.textContent = msg;
  joinError.classList.remove('hidden');
}

socket.on('join_error', ({ message }) => {
  returnToJoin(message);
});

socket.on('join_success', ({ roomCode }) => {
  showScreen(waitingScreen);
  waitingRoomCode.textContent = roomCode;
  babelLabels = null;
  languageBanner.classList.add('hidden');
  buttons.forEach(button => { button.disabled = false; });
  clearVoteHighlight();
  shuffleButtons();
});

// --- Button Randomization ---
function shuffleButtons() {
  // Fisher-Yates shuffle
  shuffledActions = [...ACTIONS];
  for (let i = shuffledActions.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffledActions[i], shuffledActions[j]] = [shuffledActions[j], shuffledActions[i]];
  }

  // Assign to buttons (use babel labels if active, otherwise defaults)
  const labels = babelLabels || DEFAULT_LABELS;
  buttons.forEach((btn, i) => {
    const action = shuffledActions[i];
    btn.dataset.action = action;
    btn.textContent = labels[action] || DEFAULT_LABELS[action];
  });
}

// --- Game ---
socket.on('game_started', () => {
  showScreen(gameScreen);
  clearVoteHighlight();
});

socket.on('game_restarted', () => {
  showScreen(gameScreen);
  languageBanner.classList.add('hidden');
  babelLabels = null;
  clearVoteHighlight();
  // Re-apply default labels
  buttons.forEach((btn, i) => {
    btn.textContent = DEFAULT_LABELS[shuffledActions[i]];
  });
});

// Vote buttons
buttons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const action = btn.dataset.action;
    if (!action) return;

    socket.emit('player_vote', { action });

    // Visual feedback
    clearVoteHighlight();
    btn.classList.add('voted');

    // Show feedback toast
    showVoteFeedback();
  });

  // Prevent double-tap zoom on mobile
  btn.addEventListener('touchend', (e) => {
    e.preventDefault();
    btn.click();
  });
});

function clearVoteHighlight() {
  buttons.forEach(b => b.classList.remove('voted'));
}

function showVoteFeedback() {
  voteFeedback.classList.remove('hidden');
  // Reset animation
  voteFeedback.style.animation = 'none';
  voteFeedback.offsetHeight; // trigger reflow
  voteFeedback.style.animation = '';
  setTimeout(() => voteFeedback.classList.add('hidden'), 800);
}

// Vote cycle timer
socket.on('cycle_start', ({ duration, totalDuration }) => {
  clearVoteHighlight();
  shuffleButtons();
  startTimer(duration, totalDuration);
});

// Babel mode
socket.on('babel_activated', ({ language, labels }) => {
  languageBanner.textContent = `🗼 ${language} 🗼`;
  languageBanner.classList.remove('hidden');

  // Store babel labels so shuffleButtons() preserves them
  babelLabels = labels;

  // Replace button labels with translated text
  buttons.forEach((btn) => {
    const action = btn.dataset.action;
    if (labels[action]) {
      btn.textContent = labels[action];
    }
  });
});

// Game over
socket.on('game_over', ({ score }) => {
  showScreen(gameoverScreen);
  playerFinalScore.textContent = `Score: ${score}`;
});

// Room closed
socket.on('room_closed', () => {
  returnToJoin('This room has closed. Enter a new room code to join again.');
});

function returnToJoin(message) {
  joinRequest = null;
  showScreen(joinScreen);
  btnJoin.disabled = !socket.connected;
  showError(message);
}

// --- Timer ---
function startTimer(remainingMs, totalMs = remainingMs) {
  if (timerAnimation) cancelAnimationFrame(timerAnimation);
  const start = Date.now();

  function tick() {
    const elapsed = Date.now() - start;
    const remaining = Math.max(0, (remainingMs - elapsed) / totalMs);
    timerBarPlayer.style.width = `${remaining * 100}%`;
    timerBarPlayer.style.transition = 'none';
    if (remaining > 0) {
      timerAnimation = requestAnimationFrame(tick);
    }
  }
  tick();
}
