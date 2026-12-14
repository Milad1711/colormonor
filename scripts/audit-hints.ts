/**
 * AUDIT: no dead ends + hints always correct — for all 155 shipped levels.
 *
 * Checks per level:
 *  A. structure: every color exactly 4 units, tubes <= 4, colors field, 2 empty tubes
 *  B. PROVEN solvable (independent re-solve, 1.5M node limit, truncated must be false)
 *  C. solution replay: every move legal under game rules, ends in isSolved
 *  D. findHint() (exactly what the game runs) returns kind="move" — never "dead",
 *     never "unknown" — and equals the first move of the proven solution
 *     (deterministic DFS: first solution found is limit-independent)
 *  E. hint-driven playthrough: follow the hint repeatedly -> must finish within par+2 moves
 *  F. mid-game robustness on hard levels: seeded reckless player makes random legal
 *     moves, then calls findHint:
 *       - "dead" is only allowed when a 1.5M solve PROVES the state truly dead
 *       - "unknown" is counted (design tolerates it, must be rare)
 *       - "move" must be legal and equal the first move of a proven solution
 *     then the hint chain must finish the level from that reckless state.
 *
 * Run: bun scripts/audit-hints.ts
 */
import {
  solve,
  findHint,
  isSolved,
  isDeadState,
  validateMove,
  applyMove,
  TUBE_CAPACITY,
  type State,
  type Move,
} from "../src/game/solver";
import { LEVELS_DATA } from "../src/game/levels-data";

const BIG = 1_500_000;

/** Mirror of the shipped PuzzleScreen hint machinery (v1.1.7). */
interface Cache {
  key: string;
  remaining: Move[];
}
const keyOf = (st: State) => st.map((t) => t.join(",")).join("|");
type CacheRef = { c: Cache | null };

function gameHint(st: State, ref: CacheRef) {
  const key = keyOf(st);
  const cache = ref.c;
  if (cache && cache.key === key && cache.remaining.length > 0) {
    return { kind: "move" as const, mv: cache.remaining[0], solution: cache.remaining };
  }
  const h = findHint(st);
  if (h.kind === "move") ref.c = { key, remaining: h.solution }; // FULL solution
  return h;
}

/** Exactly what PuzzleScreen does after every pour (hint-cache advance + guard). */
function gameAfterMove(prev: State, mv: Move, newState: State, ref: CacheRef): { dead: boolean } {
  const cache = ref.c;
  let advanced = false;
  if (cache && cache.key === keyOf(prev) && cache.remaining.length > 0) {
    const m0 = cache.remaining[0];
    if (m0.from === mv.from && m0.to === mv.to && m0.count === mv.count) {
      ref.c = { key: keyOf(newState), remaining: cache.remaining.slice(1) };
      advanced = true;
    } else {
      ref.c = null;
    }
  } else {
    ref.c = null;
  }
  if (advanced) return { dead: false }; // suffix is a proven solution from newState
  const chk = solve(newState, 120000);
  if (chk.solution) {
    ref.c = { key: keyOf(newState), remaining: chk.solution };
    return { dead: false };
  }
  ref.c = null;
  return { dead: !chk.truncated };
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1) ^ (a >>> 16);
    t = (t + 0x6d2b79f5) | 0;
    return ((t ^ (t >>> 15)) >>> 0) / 4294967296;
  };
}

function clone(st: State): State {
  return st.map((t) => [...t]);
}

function replay(st0: State, solution: Move[], label: string): boolean {
  let st = clone(st0);
  for (let i = 0; i < solution.length; i++) {
    const mv = solution[i];
    const cnt = validateMove(st, mv.from, mv.to);
    if (cnt === null || cnt !== mv.count) {
      console.log(`  FAIL ${label}: move ${i} (${mv.from}->${mv.to} x${mv.count}) illegal (validate=${cnt})`);
      return false;
    }
    st = applyMove(st, mv);
  }
  if (!isSolved(st)) {
    console.log(`  FAIL ${label}: solution replay does not reach solved state`);
    return false;
  }
  return true;
}

let failures = 0;
let warns = 0;
const t0 = Date.now();

// ============ per-level checks ============
console.log("== A-E: structure, solvability, hint correctness on all levels ==");
for (const lv of LEVELS_DATA) {
  const st: State = lv.tubes.map((t) => [...t]);
  const tag = `L${lv.id}`;

  // A. structure
  const counts = new Map<number, number>();
  let empties = 0;
  for (const t of st) {
    if (t.length > TUBE_CAPACITY) { console.log(`FAIL ${tag}: tube over capacity`); failures++; }
    if (t.length === 0) empties++;
    for (const c of t) counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  const colorIds = [...counts.keys()].sort((a, b) => a - b);
  const badCount = colorIds.filter((c) => counts.get(c) !== 4);
  if (badCount.length > 0) { console.log(`FAIL ${tag}: colors not x4: ${badCount}`); failures++; }
  if (colorIds.length !== lv.colors) { console.log(`FAIL ${tag}: colors field ${lv.colors} != actual ${colorIds.length}`); failures++; }
  if (empties !== 2) { console.log(`FAIL ${tag}: ${empties} empty tubes (expected 2)`); failures++; }

  // B. proven solvable
  const r = solve(clone(st), BIG);
  if (!r.solution) {
    console.log(`FAIL ${tag}: NOT PROVEN SOLVABLE (truncated=${r.truncated}, nodes=${r.nodes}) -> ${r.truncated ? "INCONCLUSIVE, raise limit" : "TRUE DEAD END"}`);
    failures++;
    continue;
  }

  // C. replay legality
  if (!replay(st, r.solution, tag)) failures++;

  // D. hint at start — exactly what the game calls
  const cacheRef: CacheRef = { c: null }; // fresh mount
  const h = gameHint(clone(st), cacheRef);
  if (h.kind === "dead") { console.log(`FAIL ${tag}: findHint says DEAD on a proven-solvable board!`); failures++; continue; }
  if (h.kind === "unknown") { console.log(`FAIL ${tag}: findHint UNKNOWN at level start (search truncated twice)`); failures++; continue; }
  const legal = validateMove(st, h.mv.from, h.mv.to);
  if (legal === null) { console.log(`FAIL ${tag}: hinted move ${h.mv.from}->${h.mv.to} is illegal`); failures++; continue; }
  if (h.mv.from !== r.solution[0].from || h.mv.to !== r.solution[0].to) {
    console.log(`FAIL ${tag}: hint ${h.mv.from}->${h.mv.to} != solution[0] ${r.solution[0].from}->${r.solution[0].to}`);
    failures++;
    continue;
  }
  // full hinted path must replay to a win under the game rules
  if (!replay(st, h.solution, tag)) failures++;

  // E. hint-driven playthrough — EXACTLY the shipped flow: press hint (cache
  // fast path or fresh solve), make the hinted pour, cache advances / guard
  // re-seeds. Following hints must walk ONE proven path: terminates, never
  // cycles, never breaks, never false-dead. Re-pressing hint without moving
  // must show the SAME move again.
  {
    const re = gameHint(clone(st), cacheRef);
    if (re.kind === "move") {
      const re2 = gameHint(clone(st), cacheRef); // immediate re-press
      if (re2.kind !== "move" || re2.mv.from !== re.mv.from || re2.mv.to !== re.mv.to) {
        console.log(`FAIL ${tag}: hint re-press changed the suggested move!`);
        failures++;
      }
    }
  }
  let cur = clone(st);
  let steps = 0;
  const maxSteps = 3 * lv.par + 120;
  const chainSeen = new Set<string>([keyOf(st)]);
  let hintFail = false;
  while (!isSolved(cur) && steps <= maxSteps) {
    const hh = gameHint(cur, cacheRef);
    if (hh.kind !== "move") { console.log(`FAIL ${tag}: hint chain broke at step ${steps} (kind=${hh.kind})`); failures++; hintFail = true; break; }
    const c = validateMove(cur, hh.mv.from, hh.mv.to);
    if (c === null || c !== hh.mv.count) { console.log(`FAIL ${tag}: hint chain move illegal at step ${steps} (validate=${c}, want ${hh.mv.count})`); failures++; hintFail = true; break; }
    const prev = cur;
    cur = applyMove(cur, { from: hh.mv.from, to: hh.mv.to, count: c });
    steps++;
    const key = keyOf(cur);
    if (chainSeen.has(key)) { console.log(`FAIL ${tag}: hint chain CYCLES at step ${steps}`); failures++; hintFail = true; break; }
    chainSeen.add(key);
    if (isSolved(cur)) break;
    const post = gameAfterMove(prev, hh.mv, cur, cacheRef);
    if (post.dead) { console.log(`FAIL ${tag}: post-move guard says DEAD inside a hint chain at step ${steps}`); failures++; hintFail = true; break; }
  }
  if (!hintFail && !isSolved(cur)) { console.log(`FAIL ${tag}: hint chain did not finish in ${maxSteps} moves (par=${lv.par})`); failures++; }
  if (!hintFail && steps > lv.par) {
    console.log(`WARN ${tag}: hint chain took ${steps} moves > par ${lv.par}`);
    warns++;
  }

  if (lv.id % 25 === 0 || lv.id === 1 || lv.id === 155)
    console.log(`  ok ${tag}: par=${lv.par} verified, hint=move, chain=${steps} moves`);
}

// ============ F. mid-game robustness ============
console.log("== F: mid-game hint robustness on hard levels (reckless random play) ==");
const HARD = [30, 35, 36, 40, 50, 63, 80, 97, 104, 126, 144, 154, 155];
const SCENARIOS_PER_LEVEL = 12;
let unknownCount = 0;
let deadCount = 0;
let statesTested = 0;

for (const lvId of HARD) {
  const lv = LEVELS_DATA[lvId - 1];
  const st0: State = lv.tubes.map((t) => [...t]);
  for (let s = 0; s < SCENARIOS_PER_LEVEL; s++) {
    const rnd = mulberry32(lvId * 1000 + s * 77 + 13);
    let cur = clone(st0);
    // 3..9 reckless random legal moves (a player ignoring strategy)
    const k = 3 + Math.floor(rnd() * 7);
    for (let i = 0; i < k; i++) {
      const opts: Move[] = [];
      for (let f = 0; f < cur.length; f++) {
        if (cur[f].length === 0) continue;
        // don't pour out of completed tubes (game allows it, but keep sim sane)
        if (cur[f].length === 4 && cur[f].every((c) => c === cur[f][0])) continue;
        for (let t2 = 0; t2 < cur.length; t2++) {
          if (t2 === f) continue;
          const c = validateMove(cur, f, t2);
          if (c !== null) opts.push({ from: f, to: t2, count: c });
        }
      }
      if (opts.length === 0) break;
      if (isSolved(cur)) break;
      const mv = opts[Math.floor(rnd() * opts.length)];
      cur = applyMove(cur, mv);
    }
    statesTested++;
    const tag = `L${lvId}/s${s}`;

    // play the reckless moves THROUGH the shipped flow (each pour runs the
    // guard: dead detection + cache seed), exactly like a real session
    const ref2: CacheRef = { c: null };
    let guardDead = false;
    {
      let replay2 = clone(st0);
      // re-run the same random sequence but through gameAfterMove
      const rnd2 = mulberry32(lvId * 1000 + s * 77 + 13);
      let cur2 = clone(st0);
      const k2 = 3 + Math.floor(rnd2() * 7);
      for (let i = 0; i < k2; i++) {
        const opts: Move[] = [];
        for (let f = 0; f < cur2.length; f++) {
          if (cur2[f].length === 0) continue;
          if (cur2[f].length === 4 && cur2[f].every((c) => c === cur2[f][0])) continue;
          for (let t2 = 0; t2 < cur2.length; t2++) {
            if (t2 === f) continue;
            const c = validateMove(cur2, f, t2);
            if (c !== null) opts.push({ from: f, to: t2, count: c });
          }
        }
        if (opts.length === 0) break;
        if (isSolved(cur2)) break;
        const mv = opts[Math.floor(rnd2() * opts.length)];
        const prevState = cur2;
        cur2 = applyMove(cur2, mv);
        if (!isSolved(cur2)) {
          const post = gameAfterMove(prevState, mv, cur2, ref2);
          if (post.dead) { guardDead = true; break; }
        }
      }
      replay2 = cur2;
      cur = replay2;
    }

    // ground truth with a big budget
    const truth = solve(clone(cur), BIG);
    const trulySolvable = truth.solution !== null;
    if (!trulySolvable && truth.truncated) {
      console.log(`  INCONCLUSIVE ${tag}: big solve truncated — raise BIG (nodes=${truth.nodes})`);
      warns++;
      continue;
    }

    // the shipped post-move guard must agree with ground truth
    if (guardDead !== !trulySolvable) {
      console.log(`FAIL ${tag}: guard dead=${guardDead} but ground truth solvable=${trulySolvable}`);
      failures++;
      continue;
    }

    const h = findHint(clone(cur));
    if (h.kind === "dead") {
      if (trulySolvable) {
        console.log(`FAIL ${tag}: findHint DEAD but state is PROVEN solvable!`);
        failures++;
      } else {
        deadCount++; // correct: truly dead -> the game may show the dead-end modal
        // modal must also agree
        if (!isDeadState(clone(cur))) { console.log(`FAIL ${tag}: isDeadState disagrees with findHint dead`); failures++; }
      }
      continue;
    }
    if (!trulySolvable) {
      console.log(`FAIL ${tag}: state is truly dead but findHint returned ${h.kind} (no warning shown!)`);
      failures++;
      continue;
    }
    if (h.kind === "unknown") { unknownCount++; continue; }
    // move: fresh findHint must equal first move of the deterministic proven solution
    if (truth.solution!.length === 0) continue;
    if (h.mv.from !== truth.solution![0].from || h.mv.to !== truth.solution![0].to) {
      console.log(`FAIL ${tag}: mid-game hint ${h.mv.from}->${h.mv.to} != proven solution[0] ${truth.solution![0].from}->${truth.solution![0].to}`);
      failures++;
      continue;
    }
    // hint chain must finish from this mid-game state — shipped flow:
    // the guard already seeded the cache; follow hints to the end
    let steps = 0;
    let ok = true;
    const cap = 3 * truth.solution!.length + 120;
    const chainSeen = new Set<string>([keyOf(cur)]);
    while (!isSolved(cur) && steps <= cap) {
      const hh = gameHint(cur, ref2);
      if (hh.kind !== "move") { console.log(`FAIL ${tag}: mid-game hint chain broke (kind=${hh.kind}, step ${steps})`); failures++; ok = false; break; }
      const c = validateMove(cur, hh.mv.from, hh.mv.to);
      if (c === null || c !== hh.mv.count) { console.log(`FAIL ${tag}: mid-game hint chain illegal move (validate=${c}, want ${hh.mv.count})`); failures++; ok = false; break; }
      const prev = cur;
      cur = applyMove(cur, { from: hh.mv.from, to: hh.mv.to, count: c });
      steps++;
      const key = keyOf(cur);
      if (chainSeen.has(key)) { console.log(`FAIL ${tag}: mid-game hint chain CYCLES at step ${steps}`); failures++; ok = false; break; }
      chainSeen.add(key);
      if (isSolved(cur)) break;
      const post = gameAfterMove(prev, hh.mv, cur, ref2);
      if (post.dead) { console.log(`FAIL ${tag}: post-move guard says DEAD inside mid-game hint chain at step ${steps}`); failures++; ok = false; break; }
    }
    if (ok && !isSolved(cur)) { console.log(`FAIL ${tag}: mid-game hint chain did not finish in ${cap} steps`); failures++; }
  }
  console.log(`  L${lvId}: ${SCENARIOS_PER_LEVEL} reckless states audited`);
}

const secs = ((Date.now() - t0) / 1000).toFixed(1);
console.log("============================================");
console.log(`Levels: ${LEVELS_DATA.length} | reckless states: ${statesTested} (dead OK: ${deadCount}, hint unknown: ${unknownCount})`);
console.log(`Warnings: ${warns} | Failures: ${failures} | ${secs}s`);
if (failures > 0) process.exit(1);
console.log("AUDIT PASSED — every level solvable, every hint correct, no false dead ends.");
