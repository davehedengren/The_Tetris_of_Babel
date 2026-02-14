/**
 * tetris.js — Core Tetris game engine
 *
 * Manages the full game state: board, active piece, scoring, and piece generation.
 * Uses SRS rotation with wall kicks and a 7-bag randomizer.
 */

const { PIECES, WALL_KICKS } = require('./pieces');
const { calculateScore, calculateLevel } = require('./scoring');

const BOARD_WIDTH = 10;
const BOARD_HEIGHT = 20;
const PIECE_TYPES = Object.keys(PIECES); // ['I', 'O', 'T', 'S', 'Z', 'J', 'L']

class TetrisGame {
  constructor(options = {}) {
    this.board = this._createBoard();
    this.score = 0;
    this.level = 1;
    this.linesCleared = 0;
    this.gameOver = false;

    // Piece bag for 7-bag randomizer
    this._bag = [];

    // Add garbage rows if requested
    if (options.garbageRows) {
      this._addGarbageRows(options.garbageRows);
    }

    // Generate first two pieces: current and next
    this.nextPiece = this._drawFromBag();
    this.currentPiece = null;
    this.currentRotation = 0;
    this.position = { x: 0, y: 0 };

    this.spawnPiece();
  }

  // ── Board helpers ──────────────────────────────────────────────────

  /**
   * Create an empty 10x20 board. Each cell is 0 (empty) or a hex color string.
   */
  _createBoard() {
    const board = [];
    for (let row = 0; row < BOARD_HEIGHT; row++) {
      board.push(new Array(BOARD_WIDTH).fill(0));
    }
    return board;
  }

  /**
   * Fill the bottom N rows with random piece colors, leaving 1-2 random gaps per row.
   */
  _addGarbageRows(count) {
    const colors = PIECE_TYPES.map(t => PIECES[t].color);
    for (let i = 0; i < count; i++) {
      const row = BOARD_HEIGHT - 1 - i;
      if (row < 0) break;
      // Fill every cell with a random color
      for (let col = 0; col < BOARD_WIDTH; col++) {
        this.board[row][col] = colors[Math.floor(Math.random() * colors.length)];
      }
      // Punch 1-2 random gaps
      const gapCount = 1 + Math.floor(Math.random() * 2);
      const gaps = new Set();
      while (gaps.size < gapCount) {
        gaps.add(Math.floor(Math.random() * BOARD_WIDTH));
      }
      for (const col of gaps) {
        this.board[row][col] = 0;
      }
    }
  }

  // ── 7-bag randomizer ──────────────────────────────────────────────

  /**
   * Shuffle an array in place using Fisher-Yates.
   */
  _shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  /**
   * Draw the next piece type from the bag. Refills the bag when empty.
   */
  _drawFromBag() {
    if (this._bag.length === 0) {
      this._bag = this._shuffle([...PIECE_TYPES]);
    }
    return this._bag.pop();
  }

  // ── Collision detection ────────────────────────────────────────────

  /**
   * Check whether a piece at a given rotation and position is valid
   * (no overlap with filled cells and within board boundaries).
   *
   * @param {string} pieceType — One of 'I','O','T','S','Z','J','L'
   * @param {number} rotation  — Rotation state index (0-3)
   * @param {{x: number, y: number}} pos — Top-left grid position
   * @returns {boolean}
   */
  isValidPosition(pieceType, rotation, pos) {
    const shape = PIECES[pieceType].shapes[rotation];
    for (let row = 0; row < shape.length; row++) {
      for (let col = 0; col < shape[row].length; col++) {
        if (!shape[row][col]) continue;

        const boardX = pos.x + col;
        const boardY = pos.y + row;

        // Out of bounds
        if (boardX < 0 || boardX >= BOARD_WIDTH) return false;
        if (boardY < 0 || boardY >= BOARD_HEIGHT) return false;

        // Occupied cell
        if (this.board[boardY][boardX] !== 0) return false;
      }
    }
    return true;
  }

  // ── Piece spawning ─────────────────────────────────────────────────

  /**
   * Spawn the next piece at the top of the board.
   * Promotes nextPiece to currentPiece and draws a new nextPiece.
   * Sets gameOver = true if the new piece cannot be placed.
   */
  spawnPiece() {
    this.currentPiece = this.nextPiece;
    this.nextPiece = this._drawFromBag();
    this.currentRotation = 0;

    // Center the piece horizontally
    const shape = PIECES[this.currentPiece].shapes[0];
    this.position = {
      x: Math.floor((BOARD_WIDTH - shape[0].length) / 2),
      y: 0,
    };

    // If the spawn position is blocked, the game is over
    if (!this.isValidPosition(this.currentPiece, this.currentRotation, this.position)) {
      this.gameOver = true;
    }
  }

  // ── Movement ───────────────────────────────────────────────────────

  /**
   * Move the active piece left by one cell.
   * @returns {boolean} true if the move succeeded
   */
  moveLeft() {
    if (this.gameOver) return false;
    const newPos = { x: this.position.x - 1, y: this.position.y };
    if (this.isValidPosition(this.currentPiece, this.currentRotation, newPos)) {
      this.position = newPos;
      return true;
    }
    return false;
  }

  /**
   * Move the active piece right by one cell.
   * @returns {boolean} true if the move succeeded
   */
  moveRight() {
    if (this.gameOver) return false;
    const newPos = { x: this.position.x + 1, y: this.position.y };
    if (this.isValidPosition(this.currentPiece, this.currentRotation, newPos)) {
      this.position = newPos;
      return true;
    }
    return false;
  }

  /**
   * Move the active piece down by one cell (soft drop).
   * If the piece cannot move down, it does NOT lock automatically — the
   * caller is responsible for locking (allows for lock delay).
   * @returns {boolean} true if the move succeeded
   */
  moveDown() {
    if (this.gameOver) return false;
    const newPos = { x: this.position.x, y: this.position.y + 1 };
    if (this.isValidPosition(this.currentPiece, this.currentRotation, newPos)) {
      this.position = newPos;
      return true;
    }
    return false;
  }

  // ── Rotation with SRS wall kicks ───────────────────────────────────

  /**
   * Attempt to rotate the piece, trying SRS wall kick offsets if the
   * basic rotation is blocked.
   *
   * @param {number} direction — +1 for CW, -1 for CCW
   * @returns {boolean} true if rotation succeeded
   */
  _rotate(direction) {
    if (this.gameOver) return false;

    const fromState = this.currentRotation;
    const toState = (fromState + direction + 4) % 4;

    // Test 1: basic rotation (no offset)
    if (this.isValidPosition(this.currentPiece, toState, this.position)) {
      this.currentRotation = toState;
      return true;
    }

    // Tests 2-5: wall kick offsets
    const kickKey = `${fromState}>${toState}`;
    const kicks = WALL_KICKS[this.currentPiece][kickKey] || [];

    for (const [dx, dy] of kicks) {
      const testPos = { x: this.position.x + dx, y: this.position.y + dy };
      if (this.isValidPosition(this.currentPiece, toState, testPos)) {
        this.position = testPos;
        this.currentRotation = toState;
        return true;
      }
    }

    return false;
  }

  /**
   * Rotate the active piece clockwise.
   * @returns {boolean} true if rotation succeeded
   */
  rotateCW() {
    return this._rotate(1);
  }

  /**
   * Rotate the active piece counter-clockwise.
   * @returns {boolean} true if rotation succeeded
   */
  rotateCCW() {
    return this._rotate(-1);
  }

  // ── Hard drop ──────────────────────────────────────────────────────

  /**
   * Instantly drop the piece to the lowest valid position and lock it.
   * @returns {number} Number of rows dropped
   */
  hardDrop() {
    if (this.gameOver) return 0;
    const ghostPos = this.getGhostPosition();
    const rowsDropped = ghostPos.y - this.position.y;
    this.position = ghostPos;
    this.lockPiece();
    return rowsDropped;
  }

  // ── Ghost piece ────────────────────────────────────────────────────

  /**
   * Calculate where the current piece would land if dropped straight down.
   * @returns {{x: number, y: number}} The ghost piece position
   */
  getGhostPosition() {
    const ghost = { x: this.position.x, y: this.position.y };
    while (this.isValidPosition(this.currentPiece, this.currentRotation, { x: ghost.x, y: ghost.y + 1 })) {
      ghost.y++;
    }
    return ghost;
  }

  // ── Lock & line clearing ───────────────────────────────────────────

  /**
   * Freeze the current piece into the board, clear completed lines,
   * update score, and spawn the next piece.
   */
  lockPiece() {
    const shape = PIECES[this.currentPiece].shapes[this.currentRotation];
    const color = PIECES[this.currentPiece].color;

    // Write the piece cells onto the board
    for (let row = 0; row < shape.length; row++) {
      for (let col = 0; col < shape[row].length; col++) {
        if (!shape[row][col]) continue;
        const boardX = this.position.x + col;
        const boardY = this.position.y + row;
        if (boardY >= 0 && boardY < BOARD_HEIGHT && boardX >= 0 && boardX < BOARD_WIDTH) {
          this.board[boardY][boardX] = color;
        }
      }
    }

    // Clear lines and update score
    const cleared = this.clearLines();
    if (cleared > 0) {
      this.linesCleared += cleared;
      this.score += calculateScore(cleared, this.level);
      this.level = calculateLevel(this.linesCleared);
    }

    // Spawn the next piece
    this.spawnPiece();
  }

  /**
   * Check for and remove fully filled rows. Rows above shift down.
   * @returns {number} Number of lines cleared
   */
  clearLines() {
    let cleared = 0;

    for (let row = BOARD_HEIGHT - 1; row >= 0; row--) {
      const full = this.board[row].every(cell => cell !== 0);
      if (full) {
        // Remove the full row
        this.board.splice(row, 1);
        // Add an empty row at the top
        this.board.unshift(new Array(BOARD_WIDTH).fill(0));
        cleared++;
        // Re-check the same row index since rows shifted down
        row++;
      }
    }

    return cleared;
  }

  // ── State serialization ────────────────────────────────────────────

  /**
   * Serialize the full game state for transmission to clients.
   * @returns {object}
   */
  getState() {
    const currentShape = PIECES[this.currentPiece].shapes[this.currentRotation];
    const currentColor = PIECES[this.currentPiece].color;
    const nextShape = PIECES[this.nextPiece].shapes[0];
    const nextColor = PIECES[this.nextPiece].color;

    return {
      board: this.board.map(row => [...row]),
      currentPiece: { type: this.currentPiece, shape: currentShape, color: currentColor },
      position: { ...this.position },
      nextPiece: { type: this.nextPiece, shape: nextShape, color: nextColor },
      score: this.score,
      level: this.level,
      linesCleared: this.linesCleared,
      gameOver: this.gameOver,
      ghostPosition: this.gameOver ? null : this.getGhostPosition(),
    };
  }
}

module.exports = { TetrisGame, BOARD_WIDTH, BOARD_HEIGHT };
