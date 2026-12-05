export type Grid = number[][];

export interface Puzzle {
  puzzle: Grid;
  solution: Grid;
}

function cloneGrid(grid: Grid): Grid {
  return grid.map((row) => [...row]);
}

function emptyGrid(): Grid {
  return Array.from({ length: 9 }, () => Array(9).fill(0));
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function findEmptyCell(grid: Grid): [number, number] | null {
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (grid[r][c] === 0) return [r, c];
    }
  }
  return null;
}

export function isValidPlacement(grid: Grid, row: number, col: number, digit: number): boolean {
  for (let i = 0; i < 9; i++) {
    if (i !== col && grid[row][i] === digit) return false;
    if (i !== row && grid[i][col] === digit) return false;
  }
  const boxRow = Math.floor(row / 3) * 3;
  const boxCol = Math.floor(col / 3) * 3;
  for (let r = boxRow; r < boxRow + 3; r++) {
    for (let c = boxCol; c < boxCol + 3; c++) {
      if ((r !== row || c !== col) && grid[r][c] === digit) return false;
    }
  }
  return true;
}

function fillGrid(grid: Grid): boolean {
  const pos = findEmptyCell(grid);
  if (!pos) return true;
  const [row, col] = pos;
  const digits = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  for (const digit of digits) {
    if (isValidPlacement(grid, row, col, digit)) {
      grid[row][col] = digit;
      if (fillGrid(grid)) return true;
      grid[row][col] = 0;
    }
  }
  return false;
}

export function generateSolvedGrid(): Grid {
  const grid = emptyGrid();
  fillGrid(grid);
  return grid;
}

// Counts solutions up to `limit`. Always fills the empty cell with the fewest
// possible digits next: the plain first-empty-cell search could freeze a phone
// for many seconds on Hard and above (measured: up to 5.7 s on a computer).
function countSolutions(grid: Grid, limit: number): number {
  const rows = new Array<number>(9).fill(0);
  const cols = new Array<number>(9).fill(0);
  const boxes = new Array<number>(9).fill(0);
  const empty: number[] = [];
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const d = grid[r][c];
      if (d === 0) {
        empty.push(r * 9 + c);
        continue;
      }
      const bit = 1 << d;
      rows[r] |= bit;
      cols[c] |= bit;
      boxes[Math.floor(r / 3) * 3 + Math.floor(c / 3)] |= bit;
    }
  }
  const bitCount = (m: number): number => {
    let n = 0;
    for (; m; m &= m - 1) n++;
    return n;
  };
  const search = (left: number, max: number): number => {
    if (left === 0) return 1;
    let best = -1;
    let bestMask = 0;
    let bestCount = 10;
    for (let i = 0; i < left; i++) {
      const cell = empty[i];
      const r = Math.floor(cell / 9);
      const c = cell % 9;
      const mask = 0x3fe & ~(rows[r] | cols[c] | boxes[Math.floor(r / 3) * 3 + Math.floor(c / 3)]);
      const n = bitCount(mask);
      if (n < bestCount) {
        best = i;
        bestMask = mask;
        bestCount = n;
        if (n <= 1) break;
      }
    }
    if (bestCount === 0) return 0;
    const cell = empty[best];
    const r = Math.floor(cell / 9);
    const c = cell % 9;
    const b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
    // Take the chosen cell out of the empty list for the deeper calls.
    empty[best] = empty[left - 1];
    empty[left - 1] = cell;
    let count = 0;
    for (let d = 1; d <= 9 && count < max; d++) {
      const bit = 1 << d;
      if (!(bestMask & bit)) continue;
      rows[r] |= bit;
      cols[c] |= bit;
      boxes[b] |= bit;
      count += search(left - 1, max - count);
      rows[r] &= ~bit;
      cols[c] &= ~bit;
      boxes[b] &= ~bit;
    }
    empty[left - 1] = empty[best];
    empty[best] = cell;
    return count;
  };
  return search(empty.length, limit);
}

function hasUniqueSolution(grid: Grid): boolean {
  return countSolutions(grid, 2) === 1;
}

function removeCells(solution: Grid, cellsToRemove: number): Grid {
  const puzzle = cloneGrid(solution);
  const positions = shuffle(
    Array.from({ length: 81 }, (_, i) => [Math.floor(i / 9), i % 9] as [number, number])
  );
  let removed = 0;
  for (const [row, col] of positions) {
    if (removed >= cellsToRemove) break;
    const backup = puzzle[row][col];
    puzzle[row][col] = 0;
    if (hasUniqueSolution(puzzle)) {
      removed++;
    } else {
      puzzle[row][col] = backup;
    }
  }
  return puzzle;
}

export function generatePuzzle(cluesToKeep: number): Puzzle {
  const solution = generateSolvedGrid();
  const cellsToRemove = Math.min(81 - 17, Math.max(0, 81 - cluesToKeep));
  const puzzle = removeCells(solution, cellsToRemove);
  return { puzzle, solution };
}
