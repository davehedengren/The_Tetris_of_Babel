/**
 * pieces.js — Tetromino definitions with SRS rotation and wall kick data
 *
 * Babylonian-themed color palette:
 *   I — Gold            #C4A35A
 *   O — Deep Blue       #1E3A5F
 *   T — Terracotta      #B5651D
 *   S — Lapis Lazuli    #26619C
 *   Z — Sandstone       #D2B48C
 *   J — Burnt Sienna    #8B4513
 *   L — Bronze          #CD7F32
 *
 * Each shape array is a 2D grid where 1 = filled cell, 0 = empty.
 * Rotation states: 0 = spawn, 1 = CW, 2 = 180, 3 = CCW
 */

const PIECES = {
  I: {
    shapes: [
      // State 0
      [
        [0, 0, 0, 0],
        [1, 1, 1, 1],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ],
      // State 1 (CW)
      [
        [0, 0, 1, 0],
        [0, 0, 1, 0],
        [0, 0, 1, 0],
        [0, 0, 1, 0],
      ],
      // State 2 (180)
      [
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [1, 1, 1, 1],
        [0, 0, 0, 0],
      ],
      // State 3 (CCW)
      [
        [0, 1, 0, 0],
        [0, 1, 0, 0],
        [0, 1, 0, 0],
        [0, 1, 0, 0],
      ],
    ],
    color: '#C4A35A',
  },

  O: {
    shapes: [
      // All 4 states are identical for O
      [
        [1, 1],
        [1, 1],
      ],
      [
        [1, 1],
        [1, 1],
      ],
      [
        [1, 1],
        [1, 1],
      ],
      [
        [1, 1],
        [1, 1],
      ],
    ],
    color: '#1E3A5F',
  },

  T: {
    shapes: [
      [
        [0, 1, 0],
        [1, 1, 1],
        [0, 0, 0],
      ],
      [
        [0, 1, 0],
        [0, 1, 1],
        [0, 1, 0],
      ],
      [
        [0, 0, 0],
        [1, 1, 1],
        [0, 1, 0],
      ],
      [
        [0, 1, 0],
        [1, 1, 0],
        [0, 1, 0],
      ],
    ],
    color: '#B5651D',
  },

  S: {
    shapes: [
      [
        [0, 1, 1],
        [1, 1, 0],
        [0, 0, 0],
      ],
      [
        [0, 1, 0],
        [0, 1, 1],
        [0, 0, 1],
      ],
      [
        [0, 0, 0],
        [0, 1, 1],
        [1, 1, 0],
      ],
      [
        [1, 0, 0],
        [1, 1, 0],
        [0, 1, 0],
      ],
    ],
    color: '#26619C',
  },

  Z: {
    shapes: [
      [
        [1, 1, 0],
        [0, 1, 1],
        [0, 0, 0],
      ],
      [
        [0, 0, 1],
        [0, 1, 1],
        [0, 1, 0],
      ],
      [
        [0, 0, 0],
        [1, 1, 0],
        [0, 1, 1],
      ],
      [
        [0, 1, 0],
        [1, 1, 0],
        [1, 0, 0],
      ],
    ],
    color: '#D2B48C',
  },

  J: {
    shapes: [
      [
        [1, 0, 0],
        [1, 1, 1],
        [0, 0, 0],
      ],
      [
        [0, 1, 1],
        [0, 1, 0],
        [0, 1, 0],
      ],
      [
        [0, 0, 0],
        [1, 1, 1],
        [0, 0, 1],
      ],
      [
        [0, 1, 0],
        [0, 1, 0],
        [1, 1, 0],
      ],
    ],
    color: '#8B4513',
  },

  L: {
    shapes: [
      [
        [0, 0, 1],
        [1, 1, 1],
        [0, 0, 0],
      ],
      [
        [0, 1, 0],
        [0, 1, 0],
        [0, 1, 1],
      ],
      [
        [0, 0, 0],
        [1, 1, 1],
        [1, 0, 0],
      ],
      [
        [1, 1, 0],
        [0, 1, 0],
        [0, 1, 0],
      ],
    ],
    color: '#CD7F32',
  },
};

/**
 * SRS Wall Kick Data
 *
 * Keys are "fromState>toState". Each entry is an array of (dx, dy) offsets
 * to try in order. The first test is always (0, 0) which is implicit in the
 * rotation logic, so these arrays start from test 2 onward.
 *
 * Positive x = right, positive y = down (screen coordinates).
 *
 * Two tables: one for J/L/S/T/Z (3x3 pieces), one for I (4x4 piece).
 */

const WALL_KICKS_JLSTZ = {
  '0>1': [[-1, 0], [-1, -1], [0,  2], [-1,  2]],
  '1>0': [[ 1, 0], [ 1,  1], [0, -2], [ 1, -2]],
  '1>2': [[ 1, 0], [ 1,  1], [0, -2], [ 1, -2]],
  '2>1': [[-1, 0], [-1, -1], [0,  2], [-1,  2]],
  '2>3': [[ 1, 0], [ 1, -1], [0,  2], [ 1,  2]],
  '3>2': [[-1, 0], [-1,  1], [0, -2], [-1, -2]],
  '3>0': [[-1, 0], [-1,  1], [0, -2], [-1, -2]],
  '0>3': [[ 1, 0], [ 1, -1], [0,  2], [ 1,  2]],
};

const WALL_KICKS_I = {
  '0>1': [[-2, 0], [ 1, 0], [-2,  1], [ 1, -2]],
  '1>0': [[ 2, 0], [-1, 0], [ 2, -1], [-1,  2]],
  '1>2': [[-1, 0], [ 2, 0], [-1, -2], [ 2,  1]],
  '2>1': [[ 1, 0], [-2, 0], [ 1,  2], [-2, -1]],
  '2>3': [[ 2, 0], [-1, 0], [ 2, -1], [-1,  2]],
  '3>2': [[-2, 0], [ 1, 0], [-2,  1], [ 1, -2]],
  '3>0': [[ 1, 0], [-2, 0], [ 1,  2], [-2, -1]],
  '0>3': [[-1, 0], [ 2, 0], [-1, -2], [ 2,  1]],
};

// O piece never kicks
const WALL_KICKS_O = {
  '0>1': [], '1>0': [],
  '1>2': [], '2>1': [],
  '2>3': [], '3>2': [],
  '3>0': [], '0>3': [],
};

const WALL_KICKS = {
  I: WALL_KICKS_I,
  O: WALL_KICKS_O,
  T: WALL_KICKS_JLSTZ,
  S: WALL_KICKS_JLSTZ,
  Z: WALL_KICKS_JLSTZ,
  J: WALL_KICKS_JLSTZ,
  L: WALL_KICKS_JLSTZ,
};

module.exports = { PIECES, WALL_KICKS };
