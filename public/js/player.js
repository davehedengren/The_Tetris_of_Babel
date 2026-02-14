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

let currentVote = null;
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
btnJoin.addEventListener('click', attemptJoin);
inputName.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') attemptJoin();
});

function attemptJoin() {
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
  socket.emit('join_room', { roomCode, playerName: name });
}

function showError(msg) {
  joinError.textContent = msg;
  joinError.classList.remove('hidden');
}

socket.on('join_error', ({ message }) => {
  showError(message);
  btnJoin.disabled = false;
});

socket.on('join_success', ({ roomCode, babelActive, language }) => {
  joinScreen.classList.add('hidden');
  waitingScreen.classList.remove('hidden');
  waitingRoomCode.textContent = roomCode;

  // Randomize button actions
  shuffleButtons();

  // If babel is already active (late joiner), apply it
  if (babelActive) {
    // Will get babel_activated event separately for late joiners
  }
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
  waitingScreen.classList.add('hidden');
  gameScreen.classList.remove('hidden');
  gameoverScreen.classList.add('hidden');
  currentVote = null;
  clearVoteHighlight();
});

socket.on('game_restarted', () => {
  waitingScreen.classList.add('hidden');
  gameScreen.classList.remove('hidden');
  gameoverScreen.classList.add('hidden');
  languageBanner.classList.add('hidden');
  babelLabels = null;
  currentVote = null;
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

    currentVote = action;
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
socket.on('cycle_start', ({ duration }) => {
  currentVote = null;
  clearVoteHighlight();
  shuffleButtons();
  startTimer(duration);
});

socket.on('vote_resolved', () => {
  // Reset for next cycle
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
  gameScreen.classList.add('hidden');
  gameoverScreen.classList.remove('hidden');
  playerFinalScore.textContent = `Score: ${score}`;
});

// Room closed
socket.on('room_closed', () => {
  alert('The room has been closed by the host.');
  window.location.reload();
});

// --- Timer ---
function startTimer(duration) {
  if (timerAnimation) cancelAnimationFrame(timerAnimation);
  const start = Date.now();

  function tick() {
    const elapsed = Date.now() - start;
    const remaining = Math.max(0, 1 - elapsed / duration);
    timerBarPlayer.style.width = `${remaining * 100}%`;
    timerBarPlayer.style.transition = 'none';
    if (remaining > 0) {
      timerAnimation = requestAnimationFrame(tick);
    }
  }
  tick();
}
