// The ruleset as l'Arbitro has it (its rules pack), to read and to check an answer at the source. Each rule has an
// anchor (#r-7.8): «§7.8» in an answer links here, opened in a new browser tab so the chat stays as it was.
import { useEffect, useState } from "react";
import { fetchRuleset, type Ruleset } from "../api";
import { anchorId } from "../ruleLinks";
import { RuleText } from "./RuleText";

export function RulesetView() {
  const [data, setData] = useState<Ruleset | null | "error">(null);

  useEffect(() => {
    const ctl = new AbortController();
    fetchRuleset(ctl.signal).then(setData, () => {
      if (!ctl.signal.aborted) setData("error");
    });
    return () => ctl.abort();
  }, []);

  useEffect(() => {
    if (!data || data === "error" || !window.location.hash) return;
    const el = document.getElementById(
      decodeURIComponent(window.location.hash.slice(1)),
    );
    if (el) {
      el.scrollIntoView({ block: "start" });
      el.classList.add("rule-target");
    }
  }, [data]);

  if (data === null)
    return (
      <div className="ruleset">
        <p className="empty-text">Carico il regolamento…</p>
      </div>
    );
  if (data === "error") {
    return (
      <div className="ruleset">
        <p className="empty-text">
          Il regolamento non è disponibile: il pacchetto delle regole non è
          caricato.
        </p>
      </div>
    );
  }
  // grouped by top section, in the ruleset's order
  const sections: { name: string; rules: Ruleset["rules"] }[] = [];
  for (const r of data.rules) {
    const last = sections[sections.length - 1];
    if (last && last.name === r.section) last.rules.push(r);
    else sections.push({ name: r.section, rules: [r] });
  }
  return (
    <div className="ruleset">
      <header className="ruleset-head">
        <h1>Regolamento</h1>
        <p className="subtitle">
          {data.version}. I valori segnati «provvisorio» possono cambiare.
        </p>
      </header>
      {sections.map((s) => (
        <section key={s.name} className="ruleset-section">
          <h2>{s.name}</h2>
          {s.rules.map((r) =>
            // A section's own text (its «In breve», ref without a dot: «7») is its summary, under the heading.
            /^\d+$/.test(r.ref) ? (
              <div
                key={r.ref}
                id={anchorId(r.ref)}
                className="rule rule-summary"
              >
                <RuleText text={r.text} />
              </div>
            ) : (
              <article key={r.ref} id={anchorId(r.ref)} className="rule">
                <h3>
                  <a href={`#${anchorId(r.ref)}`}>{r.title}</a>
                </h3>
                <RuleText text={r.text} />
                {r.examples?.map((e) => (
                  <p key={e} className="rule-example">
                    <strong>Esempio.</strong> {e}
                  </p>
                ))}
              </article>
            ),
          )}
        </section>
      ))}
    </div>
  );
}
