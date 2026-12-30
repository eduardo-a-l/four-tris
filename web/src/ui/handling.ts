export const HANDLING = { das: 1000 * 5 / 60, arr: 0, dcd: 0, sdf: 40 };
// Assumption: SDF multiplies a base gravity of 0.02 cells per frame.
export const SOFT_DROP_MS = 1000 / (HANDLING.sdf * 0.02 * 60);

type Dir = -1 | 1;
export class Shifter {
  private held: Dir[] = [];
  private charge = 0;
  private debt = 0;
  private cfg: { das: number; arr: number };
  constructor(cfg: { das: number; arr: number } = HANDLING) { this.cfg = cfg; }
  press(d: Dir) { this.held = [d, ...this.held.filter(h => h !== d)]; this.charge = this.debt = 0; }
  release(d: Dir) {
    if (this.held[0] === d) this.charge = this.debt = 0;
    this.held = this.held.filter(h => h !== d);
  }
  clear() { this.held = []; this.charge = this.debt = 0; }
  /** Auto-shift cells due after dt ms. ARR 0 asks for a full board width. */
  tick(dt: number): number {
    const d = this.held[0];
    if (!d) return 0;
    const before = this.charge;
    this.charge += dt;
    if (this.charge < this.cfg.das) return 0;
    if (this.cfg.arr === 0) return d * 10;
    this.debt += before < this.cfg.das ? this.charge - this.cfg.das + this.cfg.arr : dt;
    const n = Math.floor(this.debt / this.cfg.arr);
    this.debt -= n * this.cfg.arr;
    return d * n;
  }
}
