/**
 * The move lab's catalogue: every move, grouped, with boards to try it on
 * and what's known about it. A dev tool (not part of the app's build).
 */
import type { RuleId } from "../rules";

/** A board to try: its start, and whose moves are on (a chapter's; "all" for every move). */
export type Example = { start: string; chapter: string; hint?: string };
export type Flag = "proposal-1" | "proposal-2" | "issue" | "unused" | "duplicate" | "automatic";
export type Entry = { id: RuleId | `gesture-${string}`; title?: string; gesture?: string; examples: Example[]; flag?: Flag; note?: string };
export type Group = { id: string; title: string; blurb: string; entries: Entry[] };

const P1 = "Tapping the bar goes. You cancel by dragging a factor onto an equal factor across the bar; a number is split first by tapping it (into what it shares with the other side of the bar, then the rest).";

export const GROUPS: Group[] = [
  {
    id: "arrange",
    title: "Order",
    blurb: "Moves that only change the order things are written in.",
    entries: [
      { id: "commute", examples: [{ start: "7 - x", chapter: "shuffle" }, { start: "4·x·3", chapter: "shuffle" }] },
      {
        id: "swap-sides",
        examples: [{ start: "15 = x", chapter: "balance" }, { start: "x + 1 = 2y + 3", chapter: "balance", hint: "Both sides are sums: neither has a handle of its own today, so only a term can be grabbed." }],
        flag: "proposal-2",
        note: "A side that's a sum has no handle of its own on screen. With proposal 2 its + or − would grab it.",
      },
    ],
  },
  {
    id: "numbers",
    title: "Working out",
    blurb: "Arithmetic: two numbers become one.",
    entries: [
      { id: "combine", examples: [{ start: "7 + x + 5", chapter: "shuffle", hint: "Drop 5 on 7, or tap the + between them once they're side by side." }, { start: "y + 4a + 3y", chapter: "collect" }] },
      { id: "multiply-numbers", examples: [{ start: "4·x·3", chapter: "shuffle" }] },
      { id: "multiply-out", examples: [{ start: "5·2 + x", chapter: "shuffle" }] },
      { id: "evaluate-power", examples: [{ start: "4^2 + x", chapter: "powers", hint: "Drag the 2 onto the 4." }], flag: "duplicate", note: "No lesson teaches the drag; the lesson teaches the tap." },
      { id: "evaluate-log", examples: [{ start: "log_2(2) + x", chapter: "explog" }] },
    ],
  },
  {
    id: "fractions",
    title: "Fractions",
    blurb: "Cancelling, same bottoms, splitting and multiplying fractions.",
    entries: [
      { id: "cancel-factor", examples: [{ start: "7x/7", chapter: "fractions" }, { start: "(x + 1)/(2(x + 1))", chapter: "fractions" }, { start: "3·(x/3)", chapter: "fractions" }], flag: "proposal-1", note: P1 + " 3·(x/3): the 3 in front dropped on the 3 underneath." },
      { id: "add-fractions", examples: [{ start: "1/8 + 3/8", chapter: "fractions" }] },
      { id: "expand-fraction", examples: [{ start: "1/4 + 1/5", chapter: "fractions" }, { start: "(2 - x)/(x + 1) + 3", chapter: "fractions", hint: "The bottom x + 1 can't be picked up: its x and 1 each take only themselves." }], flag: "proposal-2", note: "A bottom that's a sum can't be carried onto another term today (no handle)." },
      { id: "split-fraction", examples: [{ start: "(y + 5)/2", chapter: "fractions" }] },
      { id: "multiply-fractions", examples: [{ start: "(1/5)·(3/2)", chapter: "fractions" }, { start: "6·(1/12)", chapter: "fractions", hint: "Tapping the · also works out 6·1 on top: two steps in one." }] },
      { id: "divide-by-fraction", examples: [{ start: "7/(2/5)", chapter: "fractions" }, { start: "(2/5)/(1/2)", chapter: "fractions" }] },
      { id: "times-one", examples: [{ start: "1·y + 5", chapter: "fractions" }] },
    ],
  },
  {
    id: "powers",
    title: "Powers and roots",
    blurb: "Exponents: merging, splitting, across the bar, roots as powers.",
    entries: [
      { id: "merge-powers", examples: [{ start: "y^3·y^2", chapter: "powers" }] },
      { id: "divide-powers", examples: [{ start: "y^5/y^3", chapter: "powers" }], flag: "proposal-1", note: "A bar tap today. With proposal 1 it would become a drop across the bar (y³ onto y⁵ → y^(5 − 3)), like merge-powers in a row." },
      { id: "power-of-power", examples: [{ start: "(y^3)^2", chapter: "powers" }] },
      { id: "power-of-product", examples: [{ start: "(4x)^2", chapter: "powers" }] },
      { id: "zero-power", examples: [{ start: "y^0 + 5", chapter: "powers" }] },
      { id: "power-one", examples: [{ start: "7x^1", chapter: "powers" }], flag: "automatic", note: "Also done automatically after a move (tidying), yet it has a lesson board." },
      { id: "flip-across-bar", examples: [{ start: "1/y^3", chapter: "powers" }, { start: "x^2/y^3", chapter: "powers" }], note: "With proposal 1, dropping a factor onto an equal one across the bar cancels; carrying it across to anywhere else still flips its exponent. The two must not get in each other's way." },
      { id: "split-exponent", examples: [{ start: "2^(y + 2)", chapter: "powers" }] },
      { id: "root-notation", examples: [{ start: "root_3(x) + 2", chapter: "roots" }, { start: "√y·y^2", chapter: "roots" }] },
      { id: "pull-out-of-power", examples: [{ start: "√(4y)", chapter: "roots" }] },
      { id: "join-powers", examples: [{ start: "√3·√7", chapter: "roots" }] },
      { id: "split-square", examples: [{ start: "√12", chapter: "roots" }, { start: "root_3(16)", chapter: "roots" }] },
    ],
  },
  {
    id: "logs",
    title: "Logs and exponentials",
    blurb: "Logs split and join; a base undoes its log.",
    entries: [
      { id: "exp-of-log", examples: [{ start: "2^(log_2(x))", chapter: "explog" }] },
      { id: "log-of-product", examples: [{ start: "ln(7x)", chapter: "explog" }] },
      { id: "log-of-power", examples: [{ start: "ln(y^3)", chapter: "explog" }] },
      { id: "power-into-log", examples: [{ start: "4ln(x)", chapter: "explog" }] },
      { id: "combine-logs", examples: [{ start: "ln(y) + ln(a)", chapter: "explog" }] },
      { id: "power-of-base", examples: [{ start: "log_2(16)", chapter: "explog" }] },
    ],
  },
  {
    id: "brackets",
    title: "Brackets",
    blurb: "Multiplying out.",
    entries: [
      { id: "distribute", examples: [{ start: "5(x + 1)", chapter: "distribute" }, { start: "-4(x - 1)", chapter: "distribute" }, { start: "(y + 3)(y + 1)", chapter: "brackets" }] },
      {
        id: "distribute-neg",
        examples: [{ start: "-(y + 1)", chapter: "distribute" }, { start: "2 - (x + 1)", chapter: "distribute", hint: "Drag the − onto the bracket." }],
        flag: "proposal-2",
        note: "Collides with proposal 2: the − of 2 − (x + 1) is between two terms, so it would grab the whole sum. Opening the bracket needs another gesture there (tapping that −, say).",
      },
      { id: "power-to-product", examples: [{ start: "(y + 3)^2", chapter: "brackets" }] },
    ],
  },
  {
    id: "factor",
    title: "Factoring",
    blurb: "Taking out what terms share; splitting to make it show.",
    entries: [
      { id: "factor-out", examples: [{ start: "2y + 2a", chapter: "factor" }, { start: "y(y + 3) + 2(y + 3)", chapter: "factor" }] },
      { id: "factor-shared", examples: [{ start: "x^2 + 4x + 2x + 8", chapter: "factor" }] },
      { id: "split-number", examples: [{ start: "15x + 10", chapter: "factor", hint: "Today 15 splits by its smallest prime (3·5), not by what it shares with 10." }, { start: "8x/12", chapter: "fractions" }], flag: "proposal-1", note: "Proposal 1 makes the split say what's shared: 8 of 8x/12 → 4·2, 12 → 4·3. The same idea would fit sums too: 15 of 15x + 10 → 5·3." },
      { id: "split-term", examples: [{ start: "y^2 + 5y + 4", chapter: "factor" }] },
      { id: "difference-of-squares", examples: [{ start: "9y^2 - 1", chapter: "factor" }] },
    ],
  },
  {
    id: "across",
    title: "Across the =",
    blurb: "Doing the same to both sides.",
    entries: [
      { id: "move-term", examples: [{ start: "y + 5 = 10", chapter: "balance" }, { start: "3y + 7 = 13", chapter: "balance" }] },
      { id: "move-sign", examples: [{ start: "-y = 5", chapter: "balance" }, { start: "-y > 2", chapter: "inequalities" }] },
      { id: "move-factor", examples: [{ start: "5y = 10", chapter: "balance" }, { start: "-3y ≥ 3", chapter: "inequalities" }] },
      { id: "move-denominator", examples: [{ start: "y/5 = 2", chapter: "balance" }, { start: "x/3 + 1 = 5", chapter: "balance" }] },
      {
        id: "move-letter-denominator",
        examples: [{ start: "(18 - 3x)/(x - 4) = 0 where x ≠ 4", chapter: "quadratic", hint: "Your screenshot: the bottom x − 4 can't be picked up, so you're stuck." }, { start: "6/x = 2 where x ≠ 0", chapter: "quadratic" }],
        flag: "issue",
        note: "The engine allows carrying x − 4 across, but nothing on screen picks it up: its x and its −4 each take only themselves. Show could even demonstrate a drag you can't make. Proposal 2 fixes this.",
      },
      { id: "move-letter-factor", examples: [{ start: "x(a - 2) = b", chapter: "all" }], flag: "unused", note: "No chapter unlocks it since Formulas was removed. Keep, fold into move-factor, or drop?" },
      { id: "move-exponent-term", examples: [{ start: "2^(y - 1) = 2^4", chapter: "balance" }] },
      { id: "root-across", examples: [{ start: "√y = 2", chapter: "balance", hint: "Tap the root first (it becomes y^(1/2)), then carry the ½ across." }, { start: "x^2 = 49", chapter: "quadratic" }] },
      { id: "exp-across", examples: [{ start: "3^x = 12", chapter: "balance" }] },
      { id: "log-across", examples: [{ start: "ln(y) = 2", chapter: "balance" }] },
    ],
  },
  {
    id: "answers",
    title: "Systems and answers",
    blurb: "Putting one equation into another; a product equal to 0.",
    entries: [
      { id: "substitute", examples: [{ start: "y = 4x; x + y = 5", chapter: "simultaneous" }] },
      { id: "zero-product", examples: [{ start: "(x - 6)(x + 1) = 0", chapter: "quadratic" }] },
    ],
  },
  {
    id: "gestures",
    title: "Gestures no lesson teaches",
    blurb: "Ways of moving that every chapter relies on, without a board of their own.",
    entries: [
      {
        id: "gesture-operator-tap",
        title: "Tap a + , − or ·",
        gesture: "Tapping the operator between two pieces works them out, as dropping one on the other would.",
        examples: [{ start: "3 + 4 + x", chapter: "shuffle" }, { start: "2·3·x", chapter: "shuffle" }, { start: "x^2 + 3x", chapter: "factor", hint: "Tapping + here factors: x(x + 3). A hidden shortcut for factor-shared." }],
        note: "Tapping the + of two terms that don't combine takes out what they share (x² + 3x → x(x + 3)). That's a factoring step behind a tap no lesson shows.",
      },
      {
        id: "gesture-hold",
        title: "Press and hold",
        gesture: "A quick press takes a whole term; a press held still takes the piece inside it.",
        examples: [{ start: "2·x·3 + 1", chapter: "shuffle", hint: "Hold the 3 to pick it out of its term, then drop it on the 2." }],
      },
      {
        id: "gesture-sign",
        title: "The minus as a piece of its own",
        gesture: "The − in front of something can be carried by itself (across the =, onto a bracket).",
        examples: [{ start: "-x = 6", chapter: "balance" }, { start: "2 - (x + 1)", chapter: "distribute" }],
        flag: "proposal-2",
        note: "With proposal 2 a − between two terms grabs the whole sum. Only a leading − (the first term's) would stay a piece of its own.",
      },
      {
        id: "numbers-first",
        examples: [{ start: "y·5", chapter: "shuffle" }],
        flag: "automatic",
        note: "Tidying: done for the learner after every move (x·2 → 2x, x¹ → x, 1·x → x), yet it has a lesson board of its own.",
      },
    ],
  },
];
