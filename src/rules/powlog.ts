import type { Expr, Log, MathState, Pow } from "../expr/types";
import { cloneFresh, frac, log, neg, negate, num, pow, prod, relOf, sum, withFlippedRel } from "../expr/build";
import { key, rootOrder } from "../expr/key";
import { evaluate, isConstant } from "../expr/eval";
import { dragCtx, isEquation, mergeInto, partner, replaceIn, setSides, without, type Candidate, type DragCtx, type Rule } from "./types";
import { asPower, dropFactor, fractionPart, raise as raiseTo, rootsCancel } from "./shapes";
import { factorsOf, roleOf, viewTerm } from "./view";
import { assumeOf, canBeNegative, isPositive, splitsOver } from "./signs";
import { allNodes, nodeAt } from "../expr/tree";
import { intoRows, isLeft, rowCount, rowOf } from "../expr/rows";
import { conditionOn, withCondition } from "../expr/conditions";
import { gcd } from "./numbers";

// ---------- helpers ----------

/** A whole-number exponent: powers like these split and merge whatever the sign of their base. */
const whole = (e: Expr) => isConstant(e) && Number.isInteger(evaluate(e, {}));

/** Nothing here can be negative (so a log of it, or a root, splits as the rules say). */
const noneNegative = (state: MathState, ...es: Expr[]) => es.every((e) => !canBeNegative(e, assumeOf(state)));

/**
 * An inequality after undoing a power or log of base b: below 1, the power
 * goes down as its exponent goes up, so the relation turns round.
 */
const acrossBase = (next: MathState, state: MathState, b: number): MathState => (relOf(state) !== "=" && b < 1 ? withFlippedRel(next, state) : next);

/** The log being dragged: the log itself, or its base (the "ln" label is the base e). */
function logAt(c: DragCtx): Log | null {
  if (c.node.kind === "log") return c.node;
  if (c.parent?.kind === "log" && c.index === 0) return c.parent;
  return null;
}

/** Where the log being dragged lives. */
function logLoc(c: DragCtx) {
  return c.node.kind === "log" ? c.loc : c.parentLoc!;
}

/** The node one level up, if it is a pow and we are its exponent. */
function exponentOf(c: DragCtx): Pow | null {
  return c.parent?.kind === "pow" && c.index === 1 ? c.parent : null;
}

/** Remove the factor with this id (leaving 1 if it was the whole thing). */
const removeFactor = (e: Expr, id: string): Expr => dropFactor(e, (f) => f.id === id) ?? e;

// ---------- powers ----------

/** (x²)³ → x⁶ (drop the outer exponent onto the inner one). */
export const powerOfPower: Rule = {
  id: "power-of-power",
  either: true,
  name: "Power of a power",
  gesture: "Drop an outer exponent onto the inner one — they multiply.",
  apply(state, id) {
    const c = dragCtx(state, id);
    const P = c && exponentOf(c);
    if (!c || !P || P.base.kind !== "pow") return [];
    const Q = P.base;
    // √(x²) is |x|, not x: a fractional outer power only merges onto something never negative.
    if (!whole(c.node) && !noneNegative(state, Q.base)) return [];
    // Show the operation: (x²)³ → x^(2·3); the learner multiplies 2·3 themselves.
    const exp = prod([Q.exp, c.node]);
    return [{ rule: "power-of-power", state: replaceIn(state, c.parentLoc!, pow(Q.base, exp, Q.id)), targetId: Q.exp.id }];
  },
};

/** x¹ → x (drop the 1 onto its base). */
export const powerOne: Rule = {
  id: "power-one",
  tidy: true,
  either: true,
  name: "Power of one",
  gesture: "Tap an exponent of 1, or drop it onto its base — x¹ is just x.",
  apply(state, id) {
    const c = dragCtx(state, id);
    const P = c && exponentOf(c);
    if (!c || !P || c.node.kind !== "num" || c.node.value !== 1) return [];
    return [{ rule: "power-one", state: replaceIn(state, c.parentLoc!, P.base), targetId: P.base.id }];
  },
};

/** x⁰ → 1 (drop the 0 onto its base). */
export const zeroPower: Rule = {
  id: "zero-power",
  either: true,
  name: "Power of zero",
  gesture: "Tap an exponent of 0, or drop it onto its base — anything to the power 0 is 1.",
  apply(state, id) {
    const c = dragCtx(state, id);
    const P = c && exponentOf(c);
    if (!c || !P || c.node.kind !== "num" || c.node.value !== 0) return [];
    const one = { ...num(1, P.base.id), explicit: true } as Expr; // 2x⁰ → 2·1, simplified by the learner
    return [{ rule: "zero-power", state: replaceIn(state, c.parentLoc!, one), targetId: P.base.id }];
  },
};

/**
 * x² → x·x, (x + 2)² → (x + 2)(x + 2), 4³ → 4·4·4 (tap a small whole-number exponent).
 * A power is just repeated multiplication; written out, its pieces can be
 * distributed, shared and factored like any others. The copies fly out of
 * the base.
 */
export const powerToProduct: Rule = {
  id: "power-to-product",
  name: "Write a power out",
  gesture: "Tap a small exponent to write the power out as a product: x² → x·x, 4³ → 4·4·4.",
  tap: true,
  apply(state, id) {
    const c = dragCtx(state, id);
    const P = c && exponentOf(c);
    // Roots are fractions of a power.
    if (!c || !P || P.radical || c.node.kind !== "num") return [];
    const n = c.node.value;
    if (!Number.isInteger(n) || n < 2 || n > 4) return [];
    // The base n times: the first is the base itself, the others copies of it (expr/copies.ts).
    return [{ rule: "power-to-product", state: replaceIn(state, c.parentLoc!, prod(Array.from({ length: n }, () => P.base), P.id)) }];
  },
};

/**
 * 2³ → 8, 2⁻⁶ → 1/64, 9^(1/2) → 3, 8^(2/3) → 4, (1/4)^(1/2) → 1/2 (drop the
 * exponent onto its number, or its fraction of numbers). One way only: the
 * exponent is carried onto the number. Only when it comes out whole (or a
 * fraction of whole numbers).
 */
export const evaluatePower: Rule = {
  id: "evaluate-power",
  name: "Work out a power",
  gesture: "Drop the exponent onto its number to work the power out: 2³ → 8, 9^(1/2) → 3.",
  apply(state, id) {
    const c = dragCtx(state, id);
    const P = c && exponentOf(c);
    if (!c || !P || P.radical) return [];
    // The exponent as p/q (a whole number, its negative, or a fraction of whole numbers).
    const whole = (e: Expr): number | null => (e.kind === "num" && Number.isInteger(e.value) ? e.value : e.kind === "neg" && e.arg.kind === "num" && Number.isInteger(e.arg.value) ? -e.arg.value : null);
    const e = c.node;
    const [p, q] = e.kind === "frac" ? [whole(e.num), whole(e.den)] : [whole(e), 1];
    if (p === null || q === null || q < 1) return [];
    // b^(p/q), worked out: the q-th root, whole, to the power |p|.
    const power = (b: number): number | null => {
      const r = q === 1 ? b : Math.round(Math.abs(b) ** (1 / q)) * (b < 0 && q % 2 === 1 ? -1 : 1);
      if (r ** q !== b || (b < 0 && q % 2 === 0)) return null;
      const v = r ** Math.abs(p);
      return Number.isSafeInteger(v) && Math.abs(v) <= 100_000 ? v : null;
    };
    const B = P.base;
    // The base: a number, or a fraction of positive whole numbers in lowest terms (top and bottom each worked
    // out; 6/2 is made 3 first).
    const [a, b] = B.kind === "num" ? [B.value, 1] : B.kind === "frac" && B.num.kind === "num" && B.den.kind === "num" ? [B.num.value, B.den.value] : [0, 0];
    const lowest = B.kind === "num" || (a > 0 && b > 1 && gcd(a, b) === 1);
    const [top, bottom] = lowest && b ? [power(a), b === 1 ? 1 : power(b)] : [null, null];
    if (top === null || bottom === null) return [];
    const [n, d] = p < 0 ? [bottom, top] : [top, bottom];
    const result = d === 1 ? num(n, B.id) : frac(num(n), num(d), B.id);
    return [{ rule: "evaluate-power", state: replaceIn(state, c.parentLoc!, result), targetId: B.id }];
  },
};

/**
 * √2·√3 → √(2·3), x³·y³ → (x·y)³ (drop a power onto another with the same
 * exponent: the bases share it; the way back of splitting a power). For roots
 * and other exponents that aren't whole, only as splitsOver allows. Roots of
 * one base join too, ∛2·∛2 → ∛(2·2), unless that makes n copies under an nth
 * root: those give what's inside (merge-powers: √2·√2 → 2, ∛2·∛(2·2) → 2).
 */
export const joinPowers: Rule = {
  id: "join-powers",
  undoneBy: ["pull-out-of-power"],
  name: "Same exponent: join the bases",
  gesture: "Drop a power onto another with the same exponent — the bases go under one: √2·√3 = √(2·3).",
  apply(state, id) {
    const c = dragCtx(state, id);
    const me = c?.node;
    if (c?.parent?.kind !== "prod" || me?.kind !== "pow") return [];
    const factors = c.parent.factors;
    return factors.flatMap((f, j): Candidate[] => {
      if (j === c.index || f.kind !== "pow" || !!f.radical !== !!me.radical || key(f.exp) !== key(me.exp)) return [];
      // One base: powers add their exponents instead (merge-powers), but roots join.
      if (key(f.base) === key(me.base) && !me.radical) return [];
      const cancels = j < c.index ? rootsCancel(f, me, "left", assumeOf(state)) : rootsCancel(me, f, "right", assumeOf(state));
      if (me.radical && cancels) return [];
      if (!whole(me.exp) && !splitsOver([me.base, f.base], assumeOf(state))) return [];
      // Left to right as they stood; the joined power takes the target's place and identity.
      const bases = j < c.index ? [f.base, me.base] : [me.base, f.base];
      const joined: Expr = { ...pow(prod(bases), f.exp, f.id), ...(f.radical ? { radical: true } : {}) } as Expr;
      return [{ rule: "join-powers", state: mergeInto(state, c.parentLoc!, c.parent!, c.index, j, joined), targetId: f.id }];
    });
  },
};

/** 1/x³ → x⁻³, x²/y → 1/(x⁻²y) and x⁻²/y → 1/(x²y) (carry a factor across the fraction bar, either way; its exponent flips sign). */
export const flipAcrossBar: Rule = {
  id: "flip-across-bar",
  name: "Across the fraction bar",
  gesture: "Carry a factor across the fraction bar — its exponent changes sign.",
  apply(state, id) {
    const c = dragCtx(state, id);
    if (!c) return [];
    const fc = fractionPart(state, c);
    const f = c.node;
    // No bar yet: a power with a negative exponent goes under one of its own (2⁻⁶ → 1/2⁶, 3x⁻² → 3/x²).
    if (!fc) {
      if (f.kind !== "pow" || f.exp.kind !== "neg" || f.radical) return [];
      const under = pow(f.base, negate(f.exp), f.id);
      if (c.parent?.kind === "prod") {
        const rest = c.parent.factors.filter((g) => g.id !== f.id);
        return [{ rule: "flip-across-bar", state: replaceIn(state, c.parentLoc!, frac(rest.length === 1 ? rest[0] : prod(rest, c.parent.id), under)), carry: "below" }];
      }
      // (Pulled down under the bar it makes: where it lands is too close to where it is to aim at.)
      return [{ rule: "flip-across-bar", state: replaceIn(state, c.loc, frac(num(1), under)), carry: "below" }];
    }
    const { F, fracLoc, inDen } = fc;
    if (f.kind === "num") return []; // numbers don't flip into 2⁻¹
    if (f.kind === "sum") return []; // nor a bracket into (x + 1)⁻¹: a power, a letter or a root flips
    // Across the bar a factor of the same base: dropped on it, they merge (cancel-factor, divide-powers); that's the move.
    const across = factorsOf(inDen ? F.num : F.den);
    if (across.some((g) => key(asPower(g).base) === key(asPower(f).base))) return [];
    if (f.kind === "frac") return []; // a fraction underneath is divided by (divide-by-fraction), not flipped into (2/6)⁻¹
    // The dragged node itself crosses over (x becomes the base of x⁻¹).
    // Written as a power from now on (1/√x → x^(−1/2)): the √ sign can't show a negative exponent.
    const moved: Expr = f.kind === "pow" ? pow(f.base, negate(f.exp), f.id) : pow(f, neg(num(1)));
    const result = inDen
      ? frac(prod([F.num, moved]), removeFactor(F.den, f.id), F.id)
      : frac(removeFactor(F.num, f.id), prod([F.den, moved]), F.id);
    return [{ rule: "flip-across-bar", state: replaceIn(state, fracLoc, result) }];
  },
};

// ---------- logs & exponentials ----------

/** e^(ln x) → x (drop the e onto the ln). */
export const expOfLog: Rule = {
  id: "exp-of-log",
  either: true,
  name: "e^ undoes ln",
  gesture: "Drop a base onto a log of the same base in its exponent — they cancel.",
  apply(state, id) {
    const c = dragCtx(state, id);
    if (c?.parent?.kind !== "pow" || c.index !== 0) return [];
    const L = c.parent.exp;
    if (L.kind !== "log" || key(L.base) !== key(c.node)) return [];
    return [{ rule: "exp-of-log", state: replaceIn(state, c.parentLoc!, L.arg), targetId: L.id }];
  },
};

/** ln(ab) → ln a + ln b, ln(a/b) → ln a − ln b (drop the ln onto its brackets). */
export const logOfProduct: Rule = {
  id: "log-of-product",
  undoneBy: ["combine-logs"],
  feel: { carry: "pull-out", wears: "grow-log" },
  name: "Split a log",
  gesture: "Pull a factor out of a log's brackets — it takes a copy of the log with it.",
  apply(state, id) {
    // ln(2x) → ln 2 + ln x: carry the 2 (or the x) out of the brackets. The
    // carried factor gets a copy of the ln (flying out of the original), the
    // rest keeps the original. Order stays left to right.
    const c = dragCtx(state, id);
    if (!c?.parent) return [];
    const copy = (L: Log, arg: Expr): Expr => ({ ...log(cloneFresh(L.base), arg), from: L.id });
    if (c.parent.kind === "prod") {
      const up = dragCtx(state, c.parent.id);
      const L = up?.parent;
      if (L?.kind !== "log" || up!.index !== 1) return [];
      const fs = c.parent.factors;
      const rest = prod(without(fs, c.index), c.parent.id);
      // ln(ab) = ln a + ln b only when a and b are positive (see splitsOver).
      if (!splitsOver(fs, assumeOf(state))) return [];
      const mineLog = copy(L, c.node);
      const theirs = log(L.base, rest, L.id);
      const split = sum(c.index === 0 ? [mineLog, theirs] : [theirs, mineLog]);
      return [{ rule: "log-of-product", state: replaceIn(state, up!.parentLoc!, split) }];
    }
    if (c.parent.kind === "frac") {
      const up = dragCtx(state, c.parent.id);
      const L = up?.parent;
      if (L?.kind !== "log" || up!.index !== 1) return [];
      const F = c.parent;
      if (!splitsOver([F.num, F.den], assumeOf(state))) return [];
      const split =
        c.index === 0
          ? sum([copy(L, F.num), neg(log(L.base, F.den, L.id))])
          : sum([log(L.base, F.num, L.id), neg(copy(L, F.den))]);
      return [{ rule: "log-of-product", state: replaceIn(state, up!.parentLoc!, split) }];
    }
    return [];
  },
};

/** ln(x³) → 3·ln x (carry the exponent out in front of the log). */
export const logOfPower: Rule = {
  id: "log-of-power",
  undoneBy: ["power-into-log"],
  name: "Exponent out of a log",
  gesture: "Carry the exponent inside a log out in front of it.",
  apply(state, id) {
    const c = dragCtx(state, id);
    const P = c && exponentOf(c);
    if (!c || !P) return [];
    const pc = dragCtx(state, P.id);
    const L = pc?.parent;
    if (L?.kind !== "log" || pc!.index !== 1) return [];
    // ln(x²) = 2·ln x only for positive x: ln(x²) is also there for negative x (an odd power, or a root, isn't).
    const even = whole(c.node) && evaluate(c.node, {}) % 2 === 0;
    if (even && !noneNegative(state, P.base)) return [];
    return [{ rule: "log-of-power", state: replaceIn(state, pc!.parentLoc!, prod([c.node, log(L.base, P.base, L.id)])) }];
  },
};

/** 3·ln x → ln(x³) (drop the number in front onto the log). */
export const powerIntoLog: Rule = {
  id: "power-into-log",
  undoneBy: ["log-of-power"],
  either: true,
  name: "Number into a log",
  gesture: "Drop a number multiplying a log onto it — it becomes an exponent inside.",
  apply(state, id) {
    const c = dragCtx(state, id);
    if (c?.parent?.kind !== "prod" || !isConstant(c.node)) return [];
    const factors = c.parent.factors;
    return factors.flatMap((L, j): Candidate[] => {
      if (j === c.index || L.kind !== "log") return [];
      const merged = log(L.base, pow(L.arg, c.node), L.id);
      return [
        {
          rule: "power-into-log",
          state: mergeInto(state, c.parentLoc!, c.parent!, c.index, j, merged),
          targetId: L.id,
        },
      ];
    });
  },
};

/** ln a + ln b → ln(ab), ln a − ln b → ln(a/b) (drop one log term onto another). */
export const combineLogs: Rule = {
  id: "combine-logs",
  undoneBy: ["log-of-product"],
  operatorTap: "sum",
  feel: { wears: "shed-log" },
  name: "Combine logs",
  gesture: "Drop a log onto another log with the same base — adding logs multiplies inside, subtracting divides.",
  apply(state, id) {
    // Works whichever one is carried: ln 12 − ln 3 → ln(12/3) either way. The
    // + log's inside goes on top; the result takes the target's place.
    const r = roleOf(state, id);
    if (r?.part !== "term" || r.terms.length < 2) return [];
    const c = { index: r.index, parent: nodeAt(state, r.holderLoc), parentLoc: r.holderLoc };
    const T = r.node;
    const mine = r.term.body;
    if (mine.kind !== "log") return [];
    const terms = r.terms;
    return terms.flatMap((U, j): Candidate[] => {
      const theirs = viewTerm(U).body;
      if (j === c.index || theirs.kind !== "log" || key(theirs.base) !== key(mine.base)) return [];
      if (key(theirs.arg) === key(mine.arg)) return []; // that's combining like terms (2 ln x)
      const myNeg = T.kind === "neg";
      const theirNeg = U.kind === "neg";
      const [left, right] = j < c.index ? [theirs.arg, mine.arg] : [mine.arg, theirs.arg];
      let merged: Expr;
      if (myNeg === theirNeg) {
        const l = log(theirs.base, prod([left, right]), theirs.id);
        merged = theirNeg ? neg(l, U.id) : l;
      } else {
        const top = myNeg ? theirs.arg : mine.arg;
        const bottom = myNeg ? mine.arg : theirs.arg;
        merged = log(theirs.base, frac(top, bottom), theirs.id);
      }
      return [
        {
          rule: "combine-logs",
          state: mergeInto(state, c.parentLoc!, c.parent!, c.index, j, merged),
          targetId: U.id,
        },
      ];
    });
  },
};

/** log₂8 → 3, ln e → 1, ln 1 → 0 (drop the log onto what's inside it). */
export const evaluateLog: Rule = {
  id: "evaluate-log",
  name: "Log of its own base",
  gesture: "Tap log₂(2) to make it 1 (or ln(1) to make it 0).",
  tap: true,
  apply(state, id) {
    const c = dragCtx(state, id);
    const L = c && logAt(c);
    if (!c || !L) return [];
    const v = key(L.arg) === key(L.base) ? 1 : L.arg.kind === "num" && L.arg.value === 1 ? 0 : null;
    if (v === null) return [];
    // A 1 stays visible (3·log₂2 → 3·1) for the learner to simplify themselves.
    const result: Expr = v === 1 ? { ...num(1, L.id), explicit: true } as Expr : num(v, L.id);
    return [{ rule: "evaluate-log", state: replaceIn(state, logLoc(c), result) }];
  },
};

/** The base of the nearest log whose argument piece `loc` is in (log₂(1/64): the 64's is 2), if any. */
function logBaseAround(state: MathState, loc: { side: number; path: number[] }): Expr | null {
  for (let n = loc.path.length - 1; n >= 0; n--) {
    const up = nodeAt(state, { side: loc.side, path: loc.path.slice(0, n) });
    if (up.kind === "log") return loc.path[n] === 1 ? up.base : null;
  }
  return null;
}

/** log₂(8), log₂(1/64): tap the 8 to write it as 2³ (a power of the base of the log it's in). */
export const powerOfBase: Rule = {
  id: "power-of-base",
  name: "Write as a power of the base",
  gesture: "Tap a number to write it as a power of the base it's used with: inside log₂, or across from 2ˣ (16 → 2⁴).",
  tap: true,
  apply(state, id) {
    const c = dragCtx(state, id);
    if (c?.node.kind !== "num") return [];
    // The base it goes with: the log's it's inside (the whole argument or part of it), or else one a power on the board
    // is raised from (2^(x − 3) = 16).
    const inLog = logBaseAround(state, c.loc);
    const bases = inLog
      ? [inLog]
      : state.sides.flatMap(allNodes).flatMap((e) => (e.kind === "pow" && !e.radical && e.base.kind === "num" && !isConstant(e.exp) ? [e.base] : []));
    const n = c.node.value;
    for (const B of bases) {
      if (B.kind !== "num" || B.value < 2) continue;
      const b = B.value;
      let k = 0;
      for (let v = 1; v < n; v *= b) k++;
      if (k >= 2 && b ** k === n) return [{ rule: "power-of-base", state: replaceIn(state, c.loc, pow(num(b), num(k), c.node.id)) }];
    }
    return [];
  },
};

/**
 * 2^(x − 3) → 2^x·2^(−3) (pull a term out of an exponent: the power splits into
 * two powers of the same base; the way back of "same base: add exponents").
 * Any term, out past either edge: in front (2^(x + 3) → 2^3·2^x, the 3 pulled
 * out to the left) or behind (2^x·2^3). Only for a base that is positive,
 * where it always holds.
 */
export const splitExponent: Rule = {
  id: "split-exponent",
  undoneBy: ["merge-powers"],
  feel: { carry: "pull-out" },
  name: "Same base: split the exponent",
  gesture: "Pull a term out of an exponent — the power splits into two powers of the same base.",
  apply(state, id) {
    const c = dragCtx(state, id);
    if (c?.parent?.kind !== "sum") return [];
    const E = dragCtx(state, c.parent.id);
    const P = E?.parent;
    if (P?.kind !== "pow" || E!.index !== 1 || P.radical || !isPositive(P.base, assumeOf(state))) return [];
    const rest = without(c.parent.terms, c.index);
    const kept = pow(P.base, rest.length === 1 ? rest[0] : sum(rest, c.parent.id), P.id);
    // The carried term takes a copy of the base out with it.
    const mine: Expr = { ...pow(cloneFresh(P.base), c.node), from: P.id };
    const pulled = (front: boolean): Candidate => ({ rule: "split-exponent", state: replaceIn(state, E!.parentLoc!, prod(front ? [mine, kept] : [kept, mine])) });
    // Where it stood first: the first term out in front, the others behind.
    return c.index === 0 ? [pulled(true), pulled(false)] : [pulled(false), pulled(true)];
  },
};

// ---------- across = ----------

/**
 * 2^(x − 3) = 2⁴ → 2^x = 2^(4 + 3): both sides powers of the same base, a term
 * of one exponent carried to the other flips sign (both sides were multiplied
 * by 2³). For a positive base other than 1; across < or >, a base above 1
 * keeps the relation's direction (and only such a base is allowed there).
 */
export const moveExponentTerm: Rule = {
  id: "move-exponent-term",
  name: "Move a term between exponents",
  feel: { wears: "flip-sign" },
  gesture: "When both sides are powers of the same base, drag a term of one exponent to the other — it flips sign.",
  apply(state, id) {
    if (!isEquation(state)) return [];
    const c = dragCtx(state, id);
    if (c?.parent?.kind !== "sum") return [];
    const E = dragCtx(state, c.parent.id);
    const P = E?.parent;
    if (P?.kind !== "pow" || E!.index !== 1 || E!.parentLoc!.path.length !== 0 || P.radical) return [];
    const otherSide = partner(c.loc.side);
    const O = state.sides[otherSide];
    if (O.kind !== "pow" || O.radical || key(O.base) !== key(P.base) || !isPositive(P.base, assumeOf(state))) return [];
    const b = isConstant(P.base) ? evaluate(P.base, {}) : NaN;
    if (b === 1 || (relOf(state) !== "=" && !(b > 1))) return [];
    const t = c.node;
    // As a term across =: −3 lands as + 3 (the 3 takes the −3's id), 3 lands as − 3 (inside a new −).
    const flipped: Expr = t.kind === "neg" ? { ...t.arg, id: t.id } : neg(t);
    const rest = without(c.parent.terms, c.index);
    const mine = pow(P.base, rest.length === 1 ? rest[0] : sum(rest, c.parent.id), P.id);
    const theirs = pow(O.base, sum([...(O.exp.kind === "sum" ? O.exp.terms : [O.exp]), flipped], O.exp.kind === "sum" ? O.exp.id : undefined), O.id);
    const sides = state.sides.slice();
    sides[c.loc.side] = mine;
    sides[otherSide] = theirs;
    return [{ rule: "move-exponent-term", state: setSides(sides) }];
  },
};

/** eˣ = 5 → x = ln 5 (drag the base across =; it turns into a log). */
export const expAcross: Rule = {
  id: "exp-across",
  name: "Undo a power across =",
  gesture: "Drag the base of a power across = — it becomes a log on the other side.",
  apply(state, id) {
    if (!isEquation(state)) return [];
    const c = dragCtx(state, id);
    if (!c || c.loc.path.length !== 1 || c.index !== 0 || c.parent?.kind !== "pow") return [];
    const b = isConstant(c.node) ? evaluate(c.node, {}) : NaN;
    if (!(b > 0) || b === 1) return [];
    const sides = state.sides.slice();
    const other = partner(c.loc.side);
    // A log of something that may be negative isn't there (2ˣ = −8 has no solution).
    if (!noneNegative(state, sides[other])) return [];
    sides[c.loc.side] = c.parent.exp;
    sides[other] = log(c.node, sides[other]);
    return [{ rule: "exp-across", state: acrossBase(setSides(sides), state, b) }];
  },
};

/**
 * ln x = 2 → x = e² (carry the ln across =; it lands as the e of e²).
 * The ln label *is* the base e, so the carried symbol visibly turns into e.
 */
export const logAcross: Rule = {
  id: "log-across",
  name: "Undo a log across =",
  gesture: "Carry the ln (or log₂) across = — it becomes e^ (or 2^) on the other side.",
  apply(state, id) {
    if (!isEquation(state)) return [];
    const c = dragCtx(state, id);
    const L = c && logAt(c);
    if (!c || !L || logLoc(c).path.length !== 0) return [];
    const b = isConstant(L.base) ? evaluate(L.base, {}) : NaN;
    if (!(b > 0) || b === 1) return [];
    const sides = state.sides.slice();
    const other = partner(c.loc.side);
    sides[c.loc.side] = L.arg;
    sides[other] = pow(L.base, sides[other], c.node.kind === "log" ? L.id : undefined);
    return [{ rule: "log-across", state: acrossBase(setSides(sides), state, b) }];
  },
};

// ---------- roots ----------

/** √x ↔ x^(1/2) (tap to switch notation). */
export const rootNotation: Rule = {
  id: "root-notation",
  name: "Root ↔ power",
  gesture: "Tap a root to write it as a power with a fraction exponent — and back.",
  tap: true,
  apply(state, id) {
    const c = dragCtx(state, id);
    if (!c) return [];
    const P = c.node.kind === "pow" ? c.node : exponentOf(c);
    const loc = c.node.kind === "pow" ? c.loc : c.parentLoc;
    if (!P || !loc || rootOrder(P.exp) === null) return [];
    // A √ sign isn't a handle of its own for this: tapping it falls through to
    // the root, and pressing it picks up the whole root (√3 carried onto √3),
    // unless the sign has a move of its own (carried across =).
    if (P.radical && c.node.kind !== "pow") return [];
    return [{ rule: "root-notation", state: replaceIn(state, loc, { ...P, radical: !P.radical }) }];
  },
};

/** √12 → √(4·3) (tap a number under a root to split off a perfect square). */
export const splitSquare: Rule = {
  id: "split-square",
  name: "Split under a root",
  gesture: "Tap a number under a root: a perfect square splits into equal factors (9 → 3·3), others split off a square (12 → 4·3).",
  tap: true,
  apply(state, id) {
    const c = dragCtx(state, id);
    if (c?.node.kind !== "num") return [];
    const holder = c.parent?.kind === "prod" ? dragCtx(state, c.parent.id) : c;
    const P = holder && holder.parent?.kind === "pow" && holder.index === 0 ? holder.parent : null;
    const n = P && rootOrder(P.exp);
    if (!P || !n) return [];
    const N = c.node.value;
    // A perfect power splits into its equal factors: 9 → 3·3 (∛8 → 2·2·2).
    const r = Math.round(N ** (1 / n));
    if (r >= 2 && r ** n === N) {
      return [{ rule: "split-square", state: replaceIn(state, c.loc, prod(Array.from({ length: n }, () => num(r)), c.node.id)) }];
    }
    // Otherwise split off the biggest perfect power: 12 → 4·3.
    let best = 1;
    for (let k = 2; k ** n <= N; k++) if (N % k ** n === 0) best = k ** n;
    if (best === 1) return [];
    return [{ rule: "split-square", state: replaceIn(state, c.loc, prod([num(best), num(N / best)], c.node.id)) }];
  },
};

/**
 * √x = 3, written x^(1/2) = 3 → x = 3² (carry the ½ across =; it lands as a square), and back:
 * x = 3² → x^(1/2) = 3 (carry the 2 across; it lands as a ½ exponent).
 * Backwards only when the squared thing is a positive number, so no solution
 * is lost (x² = 9 → x = 9^(1/2) would drop x = −3).
 */
export const rootAcross: Rule = {
  id: "root-across",
  name: "Undo a root (or square) across =",
  gesture: "Carry a root's ½ across = — it becomes a square on the other side. Carry the square back and it becomes ½ again.",
  apply(state, id) {
    if (!isEquation(state)) return [];
    const c = dragCtx(state, id);
    const P = c && exponentOf(c);
    if (!c || !P || c.parentLoc!.path.length !== 0) return [];
    const sides = state.sides.slice();
    const other = partner(c.loc.side);
    const n = rootOrder(c.node);
    if (n) {
      // What an even root equals isn't negative. Where it could be (√(x + 7) = x + 1), squaring says so, as a
      // teacher writes it beside the squared equation (where x ≥ −1): squared, the equation has the answers of
      // √(…) = −(x + 1) too, and a row squaring invents breaks it and is crossed out (expr/conditions.ts).
      // A negative number can't be (√x = −3 has no answer): no squaring then. Nor where the board's rows are
      // answers joined by "or" (x = 9^(1/2) or x = −9^(1/2)): a condition is the whole board's, and would cross
      // out the other rows' answers.
      const what = sides[other];
      const may = n % 2 === 0 && canBeNegative(what, assumeOf(state));
      if (may && (isConstant(what) || (state.join === "or" && rowCount(state) > 1))) return [];
      // The carried √ itself turns into the ² (same identity).
      sides[c.loc.side] = P.base;
      sides[other] = pow(what, num(n, c.node.id));
      const squared = { ...setSides(sides), conditions: state.conditions };
      return [{ rule: "root-across", state: may ? withCondition(squared, conditionOn(what, "≥")) : squared }];
    }
    // x² = 9 when x could be negative: x = 3 or x = −3 (an even power has two roots); x³ = −8: x = ∛(−8), one.
    if (c.node.kind === "num" && c.node.value >= 2 && canBeNegative(P.base, assumeOf(state)) && (state.rel ?? "=") === "=" && state.join !== "and") {
      const n = c.node.value;
      const k = sides[other];
      if (n % 2 === 1) {
        sides[c.loc.side] = P.base;
        sides[other] = pow(k, frac(num(1), num(n), c.node.id));
        return [{ rule: "root-across", state: setSides(sides) }];
      }
      // Even: what's on the other side mustn't be negative (x² = −4 has no answer).
      if (canBeNegative(k, assumeOf(state))) return [];
      const base = (e: Expr): [Expr, Expr] => (isLeft(c.loc.side) ? [cloneFresh(P.base), e] : [e, cloneFresh(P.base)]);
      const row = rowOf(c.loc.side);
      if (k.kind === "num" && k.value === 0) return [{ rule: "root-across", state: intoRows(state, row, [base(num(0))]) }];
      // The carried 2 becomes the first row's ½ (where the drag aims it).
      const r = (id?: string) => pow(cloneFresh(k), frac(num(1), num(n), id));
      return [{ rule: "root-across", state: intoRows(state, row, [base(r(c.node.id)), base(neg(r()))]) }];
    }
    if (c.node.kind === "num" && c.node.value >= 2 && !canBeNegative(P.base, assumeOf(state))) {
      // …and the carried ² turns back into a ½ exponent: (2ˣ)² = 16 → 2ˣ = 16^(1/2),
      // (2√x)² = 12 → 2√x = 12^(1/2). Only when what's squared can't be
      // negative, or a solution would be lost (x² = 9: x = 3, but x = −3 too),
      // unless the exercise says letters are positive.
      sides[c.loc.side] = P.base;
      sides[other] = pow(sides[other], frac(num(1), num(c.node.value), c.node.id));
      return [{ rule: "root-across", state: setSides(sides) }];
    }
    return [];
  },
};

/**
 * √(4x) → √4·√x, (2x)³ → 2³·x³ (pull a factor out of the brackets; it takes
 * its own copy of the root/exponent, flying out of the original).
 */
export const pullOutOfPower: Rule = {
  id: "pull-out-of-power",
  undoneBy: ["join-powers"],
  feel: { carry: "pull-out" },
  name: "Split a power or root",
  gesture: "Pull a factor out of a root's (or power's) brackets — it takes its own copy of the root.",
  apply(state, id) {
    const c = dragCtx(state, id);
    if (c?.parent?.kind !== "prod" && c?.parent?.kind !== "frac") return [];
    const up = dragCtx(state, c.parent.id);
    const P = up?.parent;
    if (P?.kind !== "pow" || up!.index !== 0) return [];
    // √(ab) = √a·√b only when a and b aren't negative; a whole power splits anyway.
    if (!whole(P.exp) && !splitsOver(c.parent.kind === "frac" ? [c.parent.num, c.parent.den] : c.parent.factors, assumeOf(state))) return [];
    const copy = { ...cloneFresh(P.exp), from: P.exp.id };
    // A factor that is already a power multiplies exponents: (x²y)³ → x^(2·3)·y³.
    const raise = (f: Expr, e: Expr) => raiseTo(f, e, P.radical);
    if (c.parent.kind === "frac") {
      // (x/y)² → x²/y²: pulling the top (or bottom) out splits the power over the fraction.
      const F = c.parent;
      const [eTop, eBottom] = c.index === 0 ? [copy, P.exp] : [P.exp, copy];
      return [{ rule: "pull-out-of-power", state: replaceIn(state, up!.parentLoc!, frac(raise(F.num, eTop), raise(F.den, eBottom), F.id)) }];
    }
    const mine = raise(c.node, copy);
    const restFactors = without(c.parent.factors, c.index);
    const restBase = restFactors.length === 1 ? restFactors[0] : prod(restFactors, c.parent.id);
    const rest = restBase.kind === "pow" ? raise(restBase, P.exp) : ({ ...P, base: restBase } as Expr);
    const split = prod(c.index === 0 ? [mine, rest] : [rest, mine]);
    return [{ rule: "pull-out-of-power", state: replaceIn(state, up!.parentLoc!, split) }];
  },
};

/**
 * (3·3)^(1/2) → 3^(1/2)·3^(1/2), (2x)³ → 2³·x³ (drag the exponent into the
 * brackets; every factor gets its own copy). Only when it's written as a
 * power: a √ is split by pulling a factor out instead (pull-out-of-power).
 */
export const powerOfProduct: Rule = {
  id: "power-of-product",
  name: "Exponent into the brackets",
  gesture: "Drag an exponent into its brackets — every factor inside gets its own copy.",
  apply(state, id) {
    const c = dragCtx(state, id);
    const P = c && exponentOf(c);
    if (!c || !P || P.radical) return [];
    const B = P.base;
    const n = c.node;
    // (ab)^(1/2) = a^(1/2)·b^(1/2) only as splitsOver says; a whole power spreads anyway.
    if (!whole(n) && !splitsOver(B.kind === "prod" ? B.factors : B.kind === "frac" ? [B.num, B.den] : [B], assumeOf(state))) return [];
    // A factor that is already a power multiplies exponents: (x²y)³ → x^(2·3)·y³.
    let spread: Expr;
    if (B.kind === "prod") spread = prod(B.factors.map((f) => raiseTo(f, n)), B.id);
    else if (B.kind === "frac") spread = frac(raiseTo(B.num, n), raiseTo(B.den, n), B.id);
    else return [];
    return [{ rule: "power-of-product", state: replaceIn(state, c.parentLoc!, spread), targetId: B.id }];
  },
};
