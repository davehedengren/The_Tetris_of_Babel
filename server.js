require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const QRCode = require('qrcode');
const { TetrisGame } = require('./game/tetris');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

// Serve static files
app.use(express.static(path.join(__dirname, 'public')));

// Routes
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'player.html'));
});

app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

// Generate QR code as data URL
app.get('/api/qr/:roomCode', async (req, res) => {
  try {
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const url = `${baseUrl}/?room=${req.params.roomCode}`;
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

function getRandomLanguage() {
  return languages[Math.floor(Math.random() * languages.length)];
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
  const tally = { left: 0, right: 0, down: 0, rotateCW: 0, rotateCCW: 0 };
  for (const action of room.votes.values()) {
    if (tally.hasOwnProperty(action)) {
      tally[action]++;
    }
  }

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
    const roomCode = generateRoomCode();
    rooms.set(roomCode, {
      game: null,
      players: new Map(),
      votes: new Map(),
      voteCycleMs: 3000,
      babelActive: false,
      voteTimer: null,
      adminSocket: socket.id,
      cycleStartTime: null
    });
    socket.join(`admin-${roomCode}`);
    socket.roomCode = roomCode;
    socket.isAdmin = true;
    socket.emit('room_created', { roomCode });
    console.log(`Room created: ${roomCode}`);
  });

  // Player joins a room
  socket.on('join_room', ({ roomCode, playerName }) => {
    roomCode = (roomCode || '').toUpperCase().trim();
    const room = rooms.get(roomCode);
    if (!room) {
      socket.emit('join_error', { message: 'Room not found' });
      return;
    }

    socket.join(`players-${roomCode}`);
    socket.roomCode = roomCode;
    socket.playerName = playerName;
    room.players.set(socket.id, { name: playerName });

    socket.emit('join_success', {
      roomCode,
      babelActive: room.babelActive,
      language: room.babelLanguage || null
    });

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
    if (!room || !socket.isAdmin) return;

    room.game = new TetrisGame({ garbageRows: 5 });
    const state = room.game.getState();

    io.to(`admin-${socket.roomCode}`).emit('game_started', state);
    io.to(`players-${socket.roomCode}`).emit('game_started', {});

    startVoteCycle(socket.roomCode);
    console.log(`Game started in room ${socket.roomCode}`);
  });

  // Player votes
  socket.on('player_vote', ({ action }) => {
    const room = rooms.get(socket.roomCode);
    if (!room || !room.game || room.game.gameOver) return;

    const validActions = ['left', 'right', 'down', 'rotateCW', 'rotateCCW'];
    if (!validActions.includes(action)) return;

    // Last vote wins (player can change their mind)
    room.votes.set(socket.id, action);

    // Send live vote tally to admin
    const tally = { left: 0, right: 0, down: 0, rotateCW: 0, rotateCCW: 0 };
    for (const a of room.votes.values()) {
      if (tally.hasOwnProperty(a)) tally[a]++;
    }
    io.to(`admin-${socket.roomCode}`).emit('vote_update', { votes: tally });
  });

  // Admin triggers Babel mode
  socket.on('trigger_babel', () => {
    const room = rooms.get(socket.roomCode);
    if (!room || !socket.isAdmin) return;

    room.babelActive = true;

    // Assign each player a random language
    for (const [playerId] of room.players) {
      const lang = getRandomLanguage();
      const playerSocket = io.sockets.sockets.get(playerId);
      if (playerSocket) {
        playerSocket.emit('babel_activated', {
          language: lang.name,
          labels: lang.labels
        });
      }
    }

    // Store that babel is active for new joiners
    room.babelLanguage = true;

    io.to(`admin-${socket.roomCode}`).emit('babel_triggered', {});
    console.log(`Babel activated in room ${socket.roomCode}`);
  });

  // Admin restarts game
  socket.on('restart_game', () => {
    const room = rooms.get(socket.roomCode);
    if (!room || !socket.isAdmin) return;

    if (room.voteTimer) clearTimeout(room.voteTimer);
    room.game = new TetrisGame({ garbageRows: 5 });
    room.votes.clear();
    room.babelActive = false;
    room.babelLanguage = null;

    const state = room.game.getState();
    io.to(`admin-${socket.roomCode}`).emit('game_started', state);
    io.to(`players-${socket.roomCode}`).emit('game_restarted', {});

    startVoteCycle(socket.roomCode);
  });

  // Handle disconnect
  socket.on('disconnect', () => {
    if (socket.roomCode) {
      const room = rooms.get(socket.roomCode);
      if (room) {
        if (socket.isAdmin) {
          // Clean up room
          if (room.voteTimer) clearTimeout(room.voteTimer);
          io.to(`players-${socket.roomCode}`).emit('room_closed', {});
          rooms.delete(socket.roomCode);
          console.log(`Room ${socket.roomCode} closed (admin left)`);
        } else {
          room.players.delete(socket.id);
          room.votes.delete(socket.id);
          io.to(`admin-${socket.roomCode}`).emit('player_left', {
            playerCount: room.players.size
          });
        }
      }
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
