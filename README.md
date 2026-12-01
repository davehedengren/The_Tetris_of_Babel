# The Tetris of Babel

A multiplayer voting-based Tetris game where players collectively control the falling pieces through real-time votes. Inspired by the Tower of Babel, the game features a Babylonian aesthetic and a chaotic "Babel Mode" that scrambles button labels into random languages.

## How It Works

1. An admin/host creates a room and displays the game on a shared screen
2. Players join on their phones using a room code or QR code
3. Each vote cycle, players vote on what the piece should do (move left, right, down, rotate)
4. The majority vote wins (ties broken randomly) and the action is executed
5. Standard Tetris rules apply — clear lines, score points, don't let the board fill up

### Babel Mode

The admin can trigger "Babel Mode" at any time. When activated, each player's button labels are randomly reassigned to a different language (Arabic, Japanese, Hindi, Korean, and 20+ others). Players must figure out which button does what while the tower keeps growing.

## Tech Stack

- **Backend:** Node.js, Express, Socket.IO
- **Frontend:** Vanilla JS, HTML5 Canvas
- **Art Generation:** Google Gemini API (optional)

## Getting Started

[Host a game](https://tetris-of-babel-production.up.railway.app/admin) on the projector and select **Create Room**. Students can scan the QR code or [open the player page](https://tetris-of-babel-production.up.railway.app/) and enter the four-letter code. They can join once voting has started, including during Babel Mode.

Refresh the teacher page in the same tab to return to the room. The server keeps it available for two minutes after the teacher disconnects. Rooms are held in memory on a single Railway instance and end if the service restarts.

### Run locally

```bash
# Install dependencies
npm install

# Start the server
npm start
```

The server runs on `http://localhost:3000` (or the `PORT` environment variable).

- **Admin/Host:** `http://localhost:3000/admin` — create a room, display the game board, manage the session
- **Players:** `http://localhost:3000/` — join with a room code and player name

### Generating Art Assets (Optional)

The game ships with AI-generated Babylonian-themed art. To regenerate:

```bash
# Requires GEMINI_API_KEY in .env
npm run generate-art
```

## Project Structure

```
├── server.js              # Express/Socket.IO server, game loop, vote resolution
├── game/
│   ├── tetris.js          # Core Tetris engine (board, movement, rotation, line clearing)
│   ├── pieces.js          # Tetromino definitions, SRS wall kicks, color palette
│   └── scoring.js         # Score calculation and level progression
├── data/
│   └── languages.json     # 20+ languages for Babel Mode button labels
├── public/
│   ├── admin.html         # Host display (game board, vote tallies, controls)
│   ├── player.html        # Player interface (voting buttons)
│   ├── js/
│   │   ├── admin.js       # Admin UI rendering (canvas, votes, QR code)
│   │   ├── player.js      # Player UI logic (voting, babel mode, feedback)
│   │   └── socket-client.js
│   ├── css/
│   │   ├── admin.css
│   │   └── player.css
│   └── assets/            # Generated images (logo, background, game over)
└── scripts/
    └── generate-art.js    # Gemini-powered art generation
```

## Game Mechanics

- **Board:** 10 wide x 20 tall
- **Pieces:** Standard 7 tetrominoes (I, O, T, S, Z, J, L)
- **Rotation:** Super Rotation System (SRS) with wall kicks
- **Randomizer:** 7-bag system for fair piece distribution
- **Scoring:** 100/300/500/800 points for 1/2/3/4 lines, multiplied by level
- **Levels:** Every 10 lines cleared increases the level
- **Speed:** Vote cycle duration decreases with level (3s down to 1s)

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `PORT` | No | Server port (default: 3000) |
| `PUBLIC_BASE_URL` | No | Public origin for QR links. Railway uses its generated HTTPS domain automatically. |
| `GEMINI_API_KEY` | No | Google Gemini API key for art generation |
