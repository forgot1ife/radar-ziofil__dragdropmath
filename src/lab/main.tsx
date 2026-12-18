import { StrictMode, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { parseState } from "../expr/parse";
import { ALL_RULES, RULES, type RuleId } from "../rules";
import { CHAPTERS, rulesOf } from "../game/puzzles";
import { Board } from "../ui/Board";
import { useMoveHistory } from "../ui/useMoveHistory";
import { startSettings } from "../ui/settings";
import { GROUPS, type Entry, type Example, type Flag } from "./catalogue";
import "../ui/pointerGuard";
import "../fonts.css";
import "../styles.css";
import "./lab.css";

type Verdict = "keep" | "change" | "drop";
type Saved = { verdict?: Verdict; note?: string };
type Store = { set(id: string, v: Saved): Promise<void> } | null;

const FLAGS: Record<Flag, string> = {
  "proposal-1": "Proposal 1",
  "proposal-2": "Proposal 2",
  issue: "Broken",
  unused: "Unused",
  duplicate: "Duplicate",
  automatic: "Automatic",
};

const ENTRIES = GROUPS.flatMap((g) => g.entries.map((e) => ({ ...e, group: g.id })));
const titleOf = (e: Entry) => e.title ?? (e.id in RULES ? RULES[e.id as RuleId].name : e.id);
const chapterTitle = (id: string) => (id === "all" ? "every move" : CHAPTERS.find((c) => c.id === id)?.title ?? id);
const unlockedBy = (id: string) => CHAPTERS.find((c) => c.unlocks.includes(id as RuleId))?.title;

function kindOf(id: string): string[] {
  const r = RULES[id as RuleId];
  if (!r) return ["gesture"];
  const k = [r.tap ? "tap" : "drag"];
  if (r.operatorTap) k.push(`tap the ${r.operatorTap === "sum" ? "+ / −" : "·"}`);
  if (r.either) k.push("either way round");
  if (r.tidy) k.push("automatic");
  return k;
}

const hashId = () => decodeURIComponent(location.hash.slice(1));

function Lab() {
  const [current, setCurrent] = useState(() => (ENTRIES.some((e) => e.id === hashId()) ? hashId() : "move-letter-denominator"));
  const [saved, setSaved] = useState<Record<string, Saved>>({});
  const [store, setStore] = useState<Store>(null);
  const [storeState, setStoreState] = useState<"waiting" | "on" | "off">("waiting");

  useEffect(() => {
    const on = () => ENTRIES.some((e) => e.id === hashId()) && setCurrent(hashId());
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);

  // Verdicts are kept in the artifact's store, where Claude reads them.
  useEffect(() => {
    let off: (() => void) | undefined;
    const timer = setTimeout(() => setStoreState((s) => (s === "waiting" ? "off" : s)), 10000);
    const claude = (window as unknown as { claude?: { use(n: string): Promise<any> } }).claude;
    if (!claude) {
      setStoreState("off");
      return;
    }
    claude
      .use("db")
      .then((db) => {
        if (!db) return setStoreState("off");
        const col = db.collection("verdicts");
        off = col.onSnapshot(
          (snap: { docs: { id: string; data(): Saved }[] }) => {
            clearTimeout(timer);
            setStoreState("on");
            setSaved(Object.fromEntries(snap.docs.map((d) => [d.id, d.data() ?? {}])));
          },
          () => setStoreState("off"),
        );
        setStore({ set: (id, v) => col.doc(id).set({ ...v, at: new Date().toISOString() }) });
      })
      .catch(() => setStoreState("off"));
    return () => {
      clearTimeout(timer);
      off?.();
    };
  }, []);

  const save = (id: string, v: Saved) => {
    setSaved((s) => ({ ...s, [id]: v }));
    store?.set(id, v).catch(() => setStoreState("off"));
  };

  const entry = ENTRIES.find((e) => e.id === current)!;
  const done = ENTRIES.filter((e) => saved[e.id]?.verdict).length;
  const go = (id: string) => {
    location.hash = id;
    setCurrent(id);
    document.querySelector(".lab-main")?.scrollTo({ top: 0 });
    scrollTo({ top: 0 });
  };

  return (
    <div className="lab">
      <aside className="lab-side">
        <header className="lab-brand">
          <h1>Move lab</h1>
          <p>
            {ENTRIES.length} moves and gestures · {done} judged
          </p>
        </header>
        <nav aria-label="Moves">
          {GROUPS.map((g) => (
            <section key={g.id} className="lab-group">
              <h2>{g.title}</h2>
              <ul>
                {g.entries.map((e) => {
                  const v = saved[e.id]?.verdict;
                  return (
                    <li key={e.id}>
                      <button className={`lab-item${e.id === current ? " is-on" : ""}`} onClick={() => go(e.id)} aria-current={e.id === current}>
                        <span className={`lab-dot${v ? ` v-${v}` : ""}`} aria-label={v ?? "not judged"} />
                        <span className="lab-item-name">{titleOf(e)}</span>
                        {e.flag && <span className={`lab-flag f-${e.flag}`}>{FLAGS[e.flag]}</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </nav>
      </aside>
      <main className="lab-main">
        <MoveView key={entry.id} entry={entry} saved={saved[entry.id] ?? {}} onSave={(v) => save(entry.id, v)} storeState={storeState} />
        <Pager current={current} go={go} />
      </main>
    </div>
  );
}

function Pager({ current, go }: { current: string; go: (id: string) => void }) {
  const i = ENTRIES.findIndex((e) => e.id === current);
  const prev = ENTRIES[i - 1];
  const next = ENTRIES[i + 1];
  return (
    <div className="lab-pager">
      {prev ? <button onClick={() => go(prev.id)}>← {titleOf(prev)}</button> : <span />}
      {next ? <button className="primary" onClick={() => go(next.id)}>{titleOf(next)} →</button> : <span />}
    </div>
  );
}

function MoveView({ entry, saved, onSave, storeState }: { entry: Entry & { group: string }; saved: Saved; onSave: (v: Saved) => void; storeState: string }) {
  const rule = RULES[entry.id as RuleId];
  const [allMoves, setAllMoves] = useState(false);
  const [note, setNote] = useState(saved.note ?? "");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const group = GROUPS.find((g) => g.id === entry.group)!;
  const chapter = unlockedBy(entry.id);

  const writeNote = (text: string) => {
    setNote(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onSave({ ...saved, note: text }), 900);
  };

  return (
    <article className="lab-move">
      <p className="lab-eyebrow">{group.title}</p>
      <h2 className="lab-title">{titleOf(entry)}</h2>
      <p className="lab-gesture">{entry.gesture ?? rule?.gesture}</p>
      <dl className="lab-facts">
        <div>
          <dt>Gesture</dt>
          <dd>{kindOf(entry.id).join(" · ")}</dd>
        </div>
        <div>
          <dt>Comes with</dt>
          <dd>{rule ? (chapter ?? "no chapter") : "every chapter"}</dd>
        </div>
        {rule && (
          <div>
            <dt>Id</dt>
            <dd>
              <code>{entry.id}</code>
            </dd>
          </div>
        )}
      </dl>

      {entry.note && (
        <div className={`lab-note${entry.flag ? ` f-${entry.flag}` : ""}`}>
          {entry.flag && <strong>{FLAGS[entry.flag]}. </strong>}
          {entry.note}
        </div>
      )}

      <div className="lab-boards-head">
        <h3>Try it</h3>
        <label className="lab-switch">
          <input id="all-moves" type="checkbox" checked={allMoves} onChange={(e) => setAllMoves(e.target.checked)} />
          Every move on (not just the chapter's)
        </label>
      </div>
      {entry.examples.map((x, i) => (
        <TryBoard key={`${i}-${allMoves}`} example={x} allMoves={allMoves} />
      ))}

      <section className="lab-verdict" aria-label="Your verdict">
        <h3>Your verdict</h3>
        <div className="lab-verdict-buttons" role="group">
          {(["keep", "change", "drop"] as const).map((v) => (
            <button key={v} className={`v-${v}${saved.verdict === v ? " is-on" : ""}`} aria-pressed={saved.verdict === v} onClick={() => onSave({ ...saved, note, verdict: saved.verdict === v ? undefined : v })}>
              {v === "keep" ? "Keep as it is" : v === "change" ? "Change it" : "Drop it"}
            </button>
          ))}
        </div>
        <textarea id={`note-${entry.id}`} value={note} placeholder="What feels wrong, what you expected, another case to try…" onChange={(e) => writeNote(e.target.value)} onBlur={() => onSave({ ...saved, note })} rows={3} />
        <p className="lab-store">
          {storeState === "on" ? "Saved for Claude to read." : storeState === "waiting" ? "Connecting…" : "Not saved here: open this page on claude.ai to keep verdicts."}
        </p>
      </section>
    </article>
  );
}

function TryBoard({ example, allMoves }: { example: Example; allMoves: boolean }) {
  const start = useMemo(() => parseState(example.start), [example.start]);
  const rules = useMemo(() => (allMoves || example.chapter === "all" ? ALL_RULES : rulesOf(example.chapter)), [allMoves, example.chapter]);
  const moves = useMoveHistory(start);
  return (
    <figure className="lab-board">
      <figcaption>
        <span>
          Moves of <em>{allMoves ? "every chapter" : chapterTitle(example.chapter)}</em>
        </span>
        {example.hint && <span className="lab-hint">{example.hint}</span>}
      </figcaption>
      <Board moves={moves} rules={rules} />
    </figure>
  );
}

startSettings().finally(() =>
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <Lab />
    </StrictMode>,
  ),
);
