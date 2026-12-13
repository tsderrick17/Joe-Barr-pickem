"use client";

import { POOL_CONSTITUTION } from "@/lib/pool-constitution";

/**
 * The pool's constitution, posted in full: the very text the Commissioner Handbook holds, so the two can never differ. Quick to use:
 * the contents at the top (the articles under their parts) jump straight to one, each article is a short numbered list, and the three parts are headed
 * like the sections of a printed rule book.
 */
export function Constitution() {
  const idFor = (title: string) => `rule-${title.split(" · ")[0].split(" ")[1].toLowerCase()}`;
  return (
    <article aria-label="The rulebook" className="club-rules">
      <header>
        <p>THE JOE BARR MEMORIAL PICK’EM</p>
        <h4>The Rulebook</h4>
      </header>
      <div className="club-rules-body">
      {/* The contents, as a printed book's (owner, 2026-12-03: the grid of article boxes "looks terrible"): the articles under their part,
          each a row with its numeral beside its title and an arrow, jumping to the article; Pick'em in one column and the other two parts
          beside it, so the contents take half the room (owner, 2026-12-13). */}
      <nav aria-label="Articles" className="club-rules-index">
        {/* Pick'em on its own; the rest together beside it once there is room for two columns. */}
        {[POOL_CONSTITUTION.slice(0, 1), POOL_CONSTITUTION.slice(1)].map((parts, column) => <div className="club-rules-index-column" key={column}>
          {parts.map(({ part, articles: list }) => <div key={part}>
            <p>{part.replace(/^\d+ · /, "")}</p>
            {list.map(({ title }) => {
              const [number, name] = title.split(" · ");
              return <a href={`#${idFor(title)}`} key={title} onClick={(event) => { event.preventDefault(); document.getElementById(idFor(title))?.scrollIntoView({ behavior: "smooth", block: "start" }); }}><b>{number.replace("Article ", "")}</b>{name}<i aria-hidden="true">›</i></a>;
            })}
          </div>)}
        </div>)}
      </nav>
      {POOL_CONSTITUTION.map(({ part, articles: list }) => (
        <section aria-label={part} className="club-rules-part" key={part}>
          <h5>{part}</h5>
          {list.map(({ title, clauses }) => {
            const [number, name] = title.split(" · ");
            return (
              <section aria-labelledby={`${idFor(title)}-title`} className="club-rules-article" id={idFor(title)} key={title}>
                <h6 id={`${idFor(title)}-title`}><span>{number}</span>{name}</h6>
                <ol>{clauses.map((clause) => <li key={clause}>{clause}</li>)}</ol>
              </section>
            );
          })}
        </section>
      ))}
      </div>
    </article>
  );
}
