/**
 * scoring.js — Tetris scoring and level progression
 *
 * Points per lines cleared (multiplied by current level):
 *   1 line  = 100
 *   2 lines = 300
 *   3 lines = 500
 *   4 lines = 800 (Tetris!)
 *
 * Level increases every 10 lines cleared.
 */

const LINE_SCORES = {
  1: 100,
  2: 300,
  3: 500,
  4: 800,
};

/**
 * Calculate the score earned for clearing lines at a given level.
 * @param {number} linesCleared — Number of lines cleared simultaneously (1-4)
 * @param {number} level — Current level (1-based)
 * @returns {number} Points earned, or 0 if linesCleared is out of range
 */
function calculateScore(linesCleared, level) {
  if (linesCleared < 1 || linesCleared > 4) {
    return 0;
  }
  return LINE_SCORES[linesCleared] * level;
}

/**
 * Calculate the current level based on total lines cleared.
 * Level starts at 1 and increases by 1 every 10 lines.
 * @param {number} totalLines — Total lines cleared across the entire game
 * @returns {number} Current level (minimum 1)
 */
function calculateLevel(totalLines) {
  return Math.floor(totalLines / 10) + 1;
}

module.exports = { calculateScore, calculateLevel };
