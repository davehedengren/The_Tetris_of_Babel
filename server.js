require('dotenv').config();
const express = require('express');
const http = require('http');
const { randomBytes } = require('node:crypto');
const { Server } = require('socket.io');
const path = require('path');
const QRCode = require('qrcode');
const { TetrisGame } = require('./game/tetris');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const publicBaseUrl = process.env.PUBLIC_BASE_URL ||
  (process.env.RAILWAY_PUBLIC_DOMAIN && `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`);
const hostGraceMs = 2 * 60 * 1000;

// Serve static files
app.use(express.static(path.join(__dirname, 'public')));

// Routes
app.get('/health', (req, res) => res.json({ ok: true }));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'player.html'));
});

app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

// Generate QR code as data URL
app.get('/api/qr/:roomCode', async (req, res) => {
  try {
    const joinUrl = new URL('/', publicBaseUrl || `${req.protocol}://${req.get('host')}`);
    joinUrl.searchParams.set('room', req.params.roomCode);
    const url = joinUrl.href;
    const qrDataUrl = await QRCode.toDataURL(url, {
      width: 300,
      margin: 2,
      color: { dark: '#C4A35A', light: '#14110d' }
    });
    res.json({ qr: qrDataUrl, url });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate QR code' });
  }
});

// Room management
const rooms = new Map();

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code;
  do {
    code = '';
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
  } while (rooms.has(code));
  return code;
}

// Load languages
const languages = require('./data/languages.json');

function sendBabelLanguage(socket) {
  const lang = languages[Math.floor(Math.random() * languages.length)];
  socket.emit('babel_activated', { language: lang.name, labels: lang.labels });
}

function votesByAction(room) {
  const tally = { left: 0, right: 0, down: 0, rotateCW: 0, rotateCCW: 0 };
  for (const action of room.votes.values()) {
    tally[action]++;
  }
  return tally;
}

function remainingCycleMs(room) {
  if (!room.game || room.game.gameOver) return null;
  return Math.max(1, room.cycleStartTime + room.voteCycleMs - Date.now());
}

// Vote cycle management
function startVoteCycle(roomCode) {
  const room = rooms.get(roomCode);
  if (!room || room.game.gameOver) return;

  const cycleMs = Math.max(1000, 3000 - (room.game.level - 1) * 50);
  room.voteCycleMs = cycleMs;
  room.cycleStartTime = Date.now();

  // Broadcast cycle start with duration
  io.to(`admin-${roomCode}`).emit('cycle_start', { duration: cycleMs });
  io.to(`players-${roomCode}`).emit('cycle_start', { duration: cycleMs });

  room.voteTimer = setTimeout(() => resolveVotes(roomCode), cycleMs);
}

function resolveVotes(roomCode) {
  const room = rooms.get(roomCode);
  if (!room || room.game.gameOver) return;

  // Tally votes
  const tally = votesByAction(room);

  // Find winning action
  const totalVotes = Object.values(tally).reduce((a, b) => a + b, 0);
  let action = 'down'; // default if no votes

  if (totalVotes > 0) {
    const maxVotes = Math.max(...Object.values(tally));
    const tied = Object.entries(tally).filter(([, v]) => v === maxVotes);
    action = tied[Math.floor(Math.random() * tied.length)][0];
  }

  // Execute action
  const game = room.game;
  switch (action) {
    case 'left': game.moveLeft(); break;
    case 'right': game.moveRight(); break;
    case 'down': game.hardDrop(); break;
    case 'rotateCW': game.rotateCW(); break;
    case 'rotateCCW': game.rotateCCW(); break;
  }

  // Gravity (skip if down already hard-dropped and locked)
  if (action !== 'down') {
    const moved = game.moveDown();
    if (!moved) {
      game.lockPiece();
    }
  }

  // Clear votes
  room.votes.clear();

  // Broadcast results
  const state = game.getState();
  io.to(`admin-${roomCode}`).emit('vote_resolved', { action, tally });
  io.to(`admin-${roomCode}`).emit('game_state', state);
  io.to(`players-${roomCode}`).emit('vote_resolved', { action });

  if (game.gameOver) {
    io.to(`admin-${roomCode}`).emit('game_over', { score: game.score });
    io.to(`players-${roomCode}`).emit('game_over', { score: game.score });
    return;
  }

  // Next cycle
  startVoteCycle(roomCode);
}

// Socket.IO
io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);

  // Admin creates a room
  socket.on('create_room', () => {
    if (socket.roomCode) return;
    const roomCode = generateRoomCode();
    const hostToken = randomBytes(32).toString('hex');
    rooms.set(roomCode, {
      game: null,
      players: new Map(),
      votes: new Map(),
      voteCycleMs: 3000,
      babelActive: false,
      voteTimer: null,
      adminSocket: socket.id,
      hostToken,
      closeTimer: null,
      cycleStartTime: null
    });
    socket.join(`admin-${roomCode}`);
    socket.roomCode = roomCode;
    socket.emit('room_created', { roomCode, hostToken });
    console.log(`Room created: ${roomCode}`);
  });

  socket.on('resume_room', (request) => {
    const roomCode = request?.roomCode;
    const room = rooms.get(roomCode);
    if (!room || request.hostToken !== room.hostToken ||
        (socket.roomCode && room.adminSocket !== socket.id)) {
      socket.emit('resume_error', { message: 'This teacher session is no longer available.' });
      return;
    }

    clearTimeout(room.closeTimer);
    room.closeTimer = null;
    // A page refresh can reconnect before the old connection reports a disconnect.
    const previous = io.sockets.sockets.get(room.adminSocket);
    if (previous && previous.id !== socket.id) {
      previous.leave(`admin-${roomCode}`);
      previous.roomCode = null;
      previous.emit('resume_error', { message: 'This room is open in another teacher tab.' });
    }
    room.adminSocket = socket.id;
    socket.roomCode = roomCode;
    socket.join(`admin-${roomCode}`);
    socket.emit('room_resumed', {
      roomCode,
      playerCount: room.players.size,
      babelActive: room.babelActive,
      state: room.game ? room.game.getState() : null,
      votes: votesByAction(room),
      voteCycleMs: room.voteCycleMs,
      remainingMs: remainingCycleMs(room)
    });
  });

  // Player joins a room
  socket.on('join_room', (request) => {
    const roomCode = typeof request?.roomCode === 'string' ? request.roomCode.trim().toUpperCase() : '';
    const playerName = typeof request?.playerName === 'string' ? request.playerName.trim().slice(0, 64) : '';
    const room = rooms.get(roomCode);
    if (!room) {
      socket.emit('join_error', { message: 'Room not found' });
      return;
    }
    if (!playerName || socket.roomCode) {
      socket.emit('join_error', { message: socket.roomCode ? 'You have already joined a room.' : 'Enter your name.' });
      return;
    }

    socket.join(`players-${roomCode}`);
    socket.roomCode = roomCode;
    room.players.set(socket.id, { name: playerName });

    socket.emit('join_success', { roomCode, babelActive: room.babelActive });
    if (room.game) {
      socket.emit('game_started', {});
      if (room.babelActive) sendBabelLanguage(socket);
      if (room.game.gameOver) {
        socket.emit('game_over', { score: room.game.score });
      } else {
        socket.emit('cycle_start', {
          duration: remainingCycleMs(room),
          totalDuration: room.voteCycleMs
        });
      }
    }

    // Notify admin
    io.to(`admin-${roomCode}`).emit('player_joined', {
      playerCount: room.players.size,
      playerName
    });
    console.log(`${playerName} joined room ${roomCode} (${room.players.size} players)`);
  });

  // Admin starts the game
  socket.on('start_game', () => {
    const room = rooms.get(socket.roomCode);
    if (!room || room.adminSocket !== socket.id || room.game) return;

    room.game = new TetrisGame({ garbageRows: 5 });
    const state = room.game.getState();

    io.to(`admin-${socket.roomCode}`).emit('game_started', state);
    io.to(`players-${socket.roomCode}`).emit('game_started', {});

    startVoteCycle(socket.roomCode);
    console.log(`Game started in room ${socket.roomCode}`);
  });

  // Player votes
  socket.on('player_vote', (request) => {
    const room = rooms.get(socket.roomCode);
    if (!room?.game || room.game.gameOver || !room.players.has(socket.id)) return;

    const action = request?.action;
    const validActions = ['left', 'right', 'down', 'rotateCW', 'rotateCCW'];
    if (!validActions.includes(action)) return;

    // Last vote wins (player can change their mind)
    room.votes.set(socket.id, action);

    // Send live vote tally to admin
    io.to(`admin-${socket.roomCode}`).emit('vote_update', { votes: votesByAction(room) });
  });

  // Admin triggers Babel mode
  socket.on('trigger_babel', () => {
    const room = rooms.get(socket.roomCode);
    if (!room?.game || room.adminSocket !== socket.id || room.game.gameOver || room.babelActive) return;

    room.babelActive = true;

    // Assign each player a random language
    for (const playerId of room.players.keys()) {
      const playerSocket = io.sockets.sockets.get(playerId);
      if (playerSocket) sendBabelLanguage(playerSocket);
    }

    io.to(`admin-${socket.roomCode}`).emit('babel_triggered', {});
    console.log(`Babel activated in room ${socket.roomCode}`);
  });

  // Admin restarts game
  socket.on('restart_game', () => {
    const room = rooms.get(socket.roomCode);
    if (!room?.game || room.adminSocket !== socket.id) return;

    if (room.voteTimer) clearTimeout(room.voteTimer);
    room.game = new TetrisGame({ garbageRows: 5 });
    room.votes.clear();
    room.babelActive = false;

    const state = room.game.getState();
    io.to(`admin-${socket.roomCode}`).emit('game_started', state);
    io.to(`players-${socket.roomCode}`).emit('game_restarted', {});

    startVoteCycle(socket.roomCode);
  });

  // Handle disconnect
  socket.on('disconnect', () => {
    const roomCode = socket.roomCode;
    const room = rooms.get(roomCode);
    if (!room) return;
    if (room.adminSocket === socket.id) {
      room.adminSocket = null;
      room.closeTimer = setTimeout(() => {
        clearTimeout(room.voteTimer);
        io.to(`players-${roomCode}`).emit('room_closed', {});
        for (const id of room.players.keys()) {
          const player = io.sockets.sockets.get(id);
          if (player) player.roomCode = null;
        }
        io.in(`players-${roomCode}`).socketsLeave(`players-${roomCode}`);
        rooms.delete(roomCode);
        console.log(`Room ${roomCode} closed (teacher session expired)`);
      }, hostGraceMs);
    } else if (room.players.delete(socket.id)) {
      if (room.votes.delete(socket.id)) {
        io.to(`admin-${roomCode}`).emit('vote_update', { votes: votesByAction(room) });
      }
      io.to(`admin-${roomCode}`).emit('player_left', { playerCount: room.players.size });
    }
    console.log('Client disconnected:', socket.id);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Admin: http://localhost:${PORT}/admin`);
  console.log(`Players: http://localhost:${PORT}/`);
});
