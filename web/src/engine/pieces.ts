export type Piece = 'I' | 'O' | 'T' | 'S' | 'Z' | 'J' | 'L';
export type Rot = 0 | 1 | 2 | 3; // spawn, clockwise, 180, counter-clockwise
export type Point = [number, number]; // y points up

const SPAWN: Record<Piece, { size: number; x: number; y: number; cells: Point[] }> = {
  I: { size: 4, x: 3, y: 18, cells: [[0, 2], [1, 2], [2, 2], [3, 2]] },
  O: { size: 2, x: 4, y: 20, cells: [[0, 0], [1, 0], [0, 1], [1, 1]] },
  T: { size: 3, x: 3, y: 19, cells: [[1, 2], [0, 1], [1, 1], [2, 1]] },
  S: { size: 3, x: 3, y: 19, cells: [[1, 2], [2, 2], [0, 1], [1, 1]] },
  Z: { size: 3, x: 3, y: 19, cells: [[0, 2], [1, 2], [1, 1], [2, 1]] },
  J: { size: 3, x: 3, y: 19, cells: [[0, 2], [0, 1], [1, 1], [2, 1]] },
  L: { size: 3, x: 3, y: 19, cells: [[2, 2], [0, 1], [1, 1], [2, 1]] },
};

export const spawnOf = (p: Piece) => ({ piece: p, x: SPAWN[p].x, y: SPAWN[p].y, rot: 0 as Rot });

export function shape(p: Piece, rot: Rot): Point[] {
  const { size, cells } = SPAWN[p];
  let out = cells;
  for (let i = 0; i < rot; i++) out = out.map(([x, y]): Point => [y, size - 1 - x]);
  return out;
}

// TETR.IO SRS+ tables as distributed in @haelp/teto. Keys are "from to"; y points DOWN here.
// The unkicked position is tried first and is not listed.
type Table = Record<string, Point[]>;
export const KICKS: Table = JSON.parse('{"01":[[-1,0],[-1,-1],[0,2],[-1,2]],"10":[[1,0],[1,1],[0,-2],[1,-2]],"12":[[1,0],[1,1],[0,-2],[1,-2]],"21":[[-1,0],[-1,-1],[0,2],[-1,2]],"23":[[1,0],[1,-1],[0,2],[1,2]],"32":[[-1,0],[-1,1],[0,-2],[-1,-2]],"30":[[-1,0],[-1,1],[0,-2],[-1,-2]],"03":[[1,0],[1,-1],[0,2],[1,2]],"02":[[0,-1],[1,-1],[-1,-1],[1,0],[-1,0]],"20":[[0,1],[-1,1],[1,1],[-1,0],[1,0]],"13":[[1,0],[1,-2],[1,-1],[0,-2],[0,-1]],"31":[[-1,0],[-1,-2],[-1,-1],[0,-2],[0,-1]]}');
export const I_KICKS: Table = JSON.parse('{"01":[[1,0],[-2,0],[-2,1],[1,-2]],"10":[[-1,0],[2,0],[-1,2],[2,-1]],"12":[[-1,0],[2,0],[-1,-2],[2,1]],"21":[[-2,0],[1,0],[-2,-1],[1,2]],"23":[[2,0],[-1,0],[2,-1],[-1,2]],"32":[[1,0],[-2,0],[1,-2],[-2,1]],"30":[[1,0],[-2,0],[1,2],[-2,-1]],"03":[[-1,0],[2,0],[2,1],[-1,-2]],"02":[[0,-1]],"20":[[0,1]],"13":[[1,0]],"31":[[-1,0]]}');
