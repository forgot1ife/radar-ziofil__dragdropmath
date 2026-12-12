/**
 * Small facts about expression shapes that several rules share.
 */
import type { Expr, Frac } from "../expr/types";
import { num, pow, prod } from "../expr/build";
import { nodeAt, parentLoc, type Loc } from "../expr/tree";
import { key, rootIndex } from "../expr/key";
import { without, type DragCtx } from "./types";
import { canBeNegative, type Assume } from "./signs";
import type { MathState } from "../expr/types";

/**
 * A 1 a move leaves in a product (2(x − 1) → 2x − 2·1), kept for the move to
 * show where the copy landed: tidying (game/tidy.ts) writes 2·1 as 2 right
 * after. Marks a 1, or a −1, as explicit, so normalizing doesn't drop it first.
 */
export function visibleOne(e: Expr): Expr {
  if (e.kind === "num" && e.value === 1) return { ...e, explicit: true };
  if (e.kind === "neg" && e.arg.kind === "num" && e.arg.value === 1) return { ...e, arg: { ...e.arg, explicit: true } };
  return e;
}

/** Product of the given factors, keeping 1s visible. */
export const timesVisible = (...fs: Expr[]) => prod(fs.map(visibleOne));

/** x → (x, 1); xⁿ → (x, n). */
export function asPower(e: Expr): { base: Expr; exp: Expr } {
  return e.kind === "pow" ? { base: e.base, exp: e.exp } : { base: e, exp: num(1) };
}

/**
 * `f` raised to `e`; a factor that is already a power multiplies exponents
 * ((x²)³ → x^(2·3)), keeping its identity. `radical` keeps root notation.
 */
export function raise(f: Expr, e: Expr, radical = false): Expr {
  if (f.kind === "pow") return pow(f.base, prod([f.exp, e]), f.id);
  return radical ? ({ ...pow(f, e), radical: true } as Expr) : pow(f, e);
}

/**
 * Two roots of one order n multiplied, `left`·`right` as they stand: what's
 * inside, when between them they hold n equal copies of it, which is what an
 * nth root is: √3·√3 → 3, ∛3·∛(3·3) → 3, ⁴√(2·2)·⁴√(2·2) → 2. Null when they
 * hold fewer (∛3·∛3 is ∛(3·3), that is ∛9: it takes three ∛3 to make 3), or
 * aren't roots of one order. The copy is taken from the `target` side where
 * it can be, so what's inside the root left in place stays.
 */
export function rootsCancel(left: Expr, right: Expr, target: "left" | "right", a: Assume): Expr | null {
  const n = rootIndex(left);
  if (n === null || rootIndex(right) !== n || left.kind !== "pow" || right.kind !== "pow") return null;
  const insides = [left.base, right.base];
  const factors = (e: Expr) => (e.kind === "prod" ? e.factors : [e]);
  const all = insides.flatMap(factors);
  const size = all.length / n;
  if (!Number.isInteger(size)) return null;
  const groups = Array.from({ length: n }, (_, i) => all.slice(i * size, (i + 1) * size));
  const like = (g: readonly Expr[]) => g.map((f) => key(f)).sort().join(" ");
  if (groups.some((g) => like(g) !== like(groups[0]))) return null;
  const group = target === "left" ? groups[0] : groups[n - 1];
  const whole = insides.find((e) => factors(e).length === group.length && factors(e).every((f, i) => f === group[i]));
  const inside = whole ?? (group.length === 1 ? group[0] : prod(group));
  // An even root is never negative: √(x·x) is |x|, not x. Copies of a whole
  // inside are safe (x isn't negative where √x is); others mustn't be.
  if (n % 2 === 0 && !insides.some((e) => like(factors(e)) === like(group)) && canBeNegative(inside, a)) return null;
  return inside;
}

/**
 * The fraction a node is part of: as its whole top or bottom, or as one
 * factor of it. `partLoc` is the top or bottom itself.
 */
export function fractionPart(state: MathState, c: DragCtx): { F: Frac; fracLoc: Loc; partLoc: Loc; inDen: boolean } | null {
  const up = parentLoc(c.loc);
  const partLoc = up && nodeAt(state, up).kind === "prod" ? up : c.loc;
  const fracLoc = parentLoc(partLoc);
  if (!fracLoc) return null;
  const F = nodeAt(state, fracLoc);
  if (F.kind !== "frac") return null;
  return { F, fracLoc, partLoc, inDen: partLoc.path[partLoc.path.length - 1] === 1 };
}

/** `e` without the factor `pick` finds (1, if that was all of it), or null if there's none. */
export function dropFactor(e: Expr, pick: (x: Expr) => boolean): Expr | null {
  if (pick(e)) return num(1);
  if (e.kind !== "prod") return null;
  const i = e.factors.findIndex(pick);
  return i < 0 ? null : prod(without(e.factors, i), e.id);
}
