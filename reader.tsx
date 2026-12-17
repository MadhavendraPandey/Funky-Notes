import React, { useState, useEffect, useRef, memo } from "react";
import Markdown from "react-markdown";
import gfm from "remark-gfm";
import sanitize from "rehype-sanitize";
import highlight from "rehype-highlight";
import "highlight.js/styles/github-dark.css";
import diagram from "mermaid/dist/mermaid.min.js?url";
import { api, total, num, type Store, type Doc } from "./main";
import {
  Bookmark,
  Copy,
  List,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
  X,
  Check,
  Columns2,
} from "lucide-react";
type Full = Doc & {
  body: string;
  heads: string[];
  related: any[];
  images: Record<string, string>;
};
type Props = {
  data: Store;
  page: number;
  current?: Doc;
  ids: number[];
  save: (ids: number[], changes: any) => Promise<void>;
  go: (p: number, i?: number) => void;
  pick: (ids: number[]) => void;
};
function pre({ children }: any) {
  const box = useRef<HTMLPreElement>(null);
  const [copied, done] = useState(false);
  if (children?.props?.className?.includes("language-mermaid"))
    return (
      <iframe
        sandbox="allow-scripts"
        title="Mermaid diagram"
        srcDoc={
          '<body>Rendering…<script src="' +
          diagram +
          '"></script><script src="/diagram.js"></script></body>'
        }
        onLoad={(e) =>
          e.currentTarget.contentWindow?.postMessage(
            String(children.props.children),
            "*",
          )
        }
      />
    );
  return (
    <pre ref={box}>
      <button
        title="Copy code"
        onClick={() => {
          navigator.clipboard.writeText(
            box.current?.querySelector("code")?.textContent || "",
          );
          done(true);
          setTimeout(() => done(false), 1500);
        }}
      >
        {copied ? <Check /> : <Copy />}
      </button>
      {children}
    </pre>
  );
}
const Text = memo(
  function Text({ d, docs, go }: { d: Full; docs: Doc[]; go: Props["go"] }) {
    function link(href: string) {
      try {
        const u = new URL(href, d.url);
        return ["http:", "https:"].includes(u.protocol) ? u : undefined;
      } catch {
        return;
      }
    }
    return (
      <Markdown
        remarkPlugins={[gfm]}
        rehypePlugins={[sanitize, [highlight, { ignoreMissing: true }]]}
        components={{
          pre,
          img: ({ src, alt }) => {
            const url = typeof src === "string" && link(src);
            const prefix =
              "https://github.com/" +
              (d as any).repo +
              "/blob/" +
              d.version +
              "/";
            let key = "";
            try {
              if (url && url.href.startsWith(prefix))
                key =
                  d.images[decodeURIComponent(url.href.slice(prefix.length))];
            } catch {}
            return key ? (
              <img loading="lazy" src={"/api/images/" + key} alt={alt} />
            ) : (
              <small>[Image · {alt || "see original"}]</small>
            );
          },
          a: ({ href, children }) => {
            const u = href && link(href);
            if (!u) return <span>{children}</span>;
            const target = docs.find(
              (x) => x.url.split("#")[0] === u.href.split("#")[0],
            );
            return (
              <a
                href={u.href}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => {
                  if (target) {
                    e.preventDefault();
                    if (target.id != d.id) {
                      go(6, target.id);
                      return;
                    }
                    const slug = (s: string) =>
                      s
                        .toLowerCase()
                        .replace(/[^\p{L}\p{N} -]/gu, "")
                        .replaceAll(" ", "-");
                    const h = Array.from(
                      e.currentTarget
                        .closest("article")!
                        .querySelectorAll("h1,h2,h3,h4,h5,h6"),
                    ).find(
                      (x) =>
                        slug(x.textContent || "") ===
                        decodeURIComponent(u.hash.slice(1)),
                    );
                    h?.scrollIntoView();
                  }
                }}
              >
                {children}
              </a>
            );
          },
        }}
      >
        {d.body || d.description}
      </Markdown>
    );
  },
  (a, b) => a.d === b.d,
);
function Panel({ d, docs, go, sync, children }: any) {
  const box = useRef<HTMLElement>(null),
    bar = useRef<HTMLDivElement>(null);
  const [find, search] = useState(""),
    [matches, set] = useState<HTMLElement[]>([]),
    [pos, at] = useState(0),
    [toc, list] = useState(false);
  useEffect(() => {
    const el = box.current!;
    el.querySelectorAll("mark.found").forEach((m) =>
      m.replaceWith(document.createTextNode(m.textContent || "")),
    );
    el.normalize();
    const marks: HTMLElement[] = [];
    if (find) {
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT),
        nodes: Node[] = [];
      while (w.nextNode()) nodes.push(w.currentNode);
      for (const node of nodes) {
        const text = node.textContent || "",
          lower = text.toLowerCase();
        let i = 0,
          j = 0;
        const frag = document.createDocumentFragment();
        while (
          (j = lower.indexOf(find.toLowerCase(), i)) >= 0 &&
          marks.length < 3000
        ) {
          const m = document.createElement("mark");
          m.className = "found";
          m.textContent = text.slice(j, j + find.length);
          frag.append(text.slice(i, j), m);
          marks.push(m);
          i = j + find.length;
        }
        if (i) {
          frag.append(text.slice(i));
          node.parentNode?.replaceChild(frag, node);
        }
      }
    }
    set(marks);
    at(0);
  }, [find, d]);
  useEffect(() => {
    matches[pos]?.scrollIntoView({ block: "center" });
  }, [matches, pos]);
  return (
    <section className="paper">
      {children}
      <div className="tools">
        <button title="Contents" onClick={() => list(!toc)}>
          <List />
        </button>
        <input
          placeholder="Find in document"
          value={find}
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (e.key == "Enter") at((pos + 1) % Math.max(1, matches.length));
          }}
        />
        {find && (
          <button onClick={() => at((pos + 1) % Math.max(1, matches.length))}>
            {matches.length ? pos + 1 : 0}/{matches.length} ↓
          </button>
        )}
        <a className="ml-auto" href={d.url} target="_blank" rel="noreferrer">
          Original <ArrowUpRight />
        </a>
      </div>
      {toc && (
        <div className="toc">
          {d.heads.map((h: string, i: number) => (
            <button
              key={i}
              onClick={() =>
                box.current
                  ?.querySelectorAll("h1,h2,h3,h4,h5,h6")
                  [i]?.scrollIntoView()
              }
            >
              {h}
            </button>
          ))}
        </div>
      )}
      <div className="progress">
        <div ref={bar} />
      </div>
      <article
        ref={box}
        onScroll={(e) => {
          const a = e.currentTarget,
            p = a.scrollTop / Math.max(1, a.scrollHeight - a.clientHeight);
          bar.current!.style.width = p * 100 + "%";
          sync(a, p);
        }}
      >
        {!d.hash && <h2>{d.title}</h2>}
        <Text d={d} docs={docs} go={go} />
      </article>
    </section>
  );
}
function Details({
  d,
  full,
  data,
  save,
  go,
  pick,
  page,
}: Props & { d: Doc; full: Full }) {
  const [scores, set] = useState(d.scores || d.suggestion),
    [tags, tag] = useState(d.tags);
  const related = full.related
    .filter((x) => x.common.length || x.percent >= 30 || x.heading >= 50)
    .sort((a, b) => b.percent - a.percent || b.heading - a.heading);
  return (
    <section className="details">
      <h3>Review</h3>
      <select
        value={d.status}
        onChange={(e) => save([d.id], { status: +e.target.value })}
      >
        {data.statuses.map((s, i) => (
          <option key={i} value={i}>
            {s}
          </option>
        ))}
      </select>
      <div className="tools">
        <button className="primary" onClick={() => save([d.id], { status: 1 })}>
          <Bookmark />
          Keep
        </button>
        <button className="outline" onClick={() => save([d.id], { status: 8 })}>
          <X />
          Exclude
        </button>
      </div>
      <h4>Classification</h4>
      <select
        value={d.kind}
        onChange={(e) => save([d.id], { kind: +e.target.value })}
      >
        {data.kinds.map((s, i) => (
          <option key={i} value={i}>
            {s}
          </option>
        ))}
      </select>
      <details>
        <summary>Topics · {tags.map(num).join(", ")}</summary>
        {data.topics.map((t, i) => (
          <label key={i}>
            <input
              type="checkbox"
              checked={tags.includes(i)}
              onChange={(e) =>
                tag(
                  e.target.checked ? [...tags, i] : tags.filter((x) => x != i),
                )
              }
            />
            {t}
          </label>
        ))}
        <button disabled={!tags.length} onClick={() => save([d.id], { tags })}>
          Save topics
        </button>
      </details>
      <h3>
        Quality{" "}
        <strong className="ml-auto accent">
          {scores.reduce((a, b) => a + b, 0)}/100
        </strong>
      </h3>
      <small>
        {d.scores
          ? "Manual assessment"
          : d.hash
            ? "Heuristic suggestion"
            : "Unscored link"}{" "}
        · Accuracy unverified
      </small>
      {data.criteria.map((t, i) => (
        <label key={i} className="score">
          {t}
          <input
            type="number"
            min="0"
            max={data.weights[i]}
            value={scores[i]}
            onChange={(e) =>
              set(
                scores.map((n, j) =>
                  i == j
                    ? Math.min(
                        data.weights[i],
                        Math.max(0, Math.round(+e.target.value)),
                      )
                    : n,
                ),
              )
            }
          />
          /{data.weights[i]}
        </label>
      ))}
      <div className="tools">
        <button className="outline" onClick={() => save([d.id], { scores })}>
          Save score
        </button>
        <button
          onClick={() => {
            set(d.suggestion);
            save([d.id], { scores: null });
          }}
        >
          Reset
        </button>
      </div>
      <details>
        <summary>How scoring works</summary>
        <p>
          Suggestions · {d.suggestion.join(" / ")}. Five keyword groups each
          measure testing steps, technical signals and technique variety.
          Examples and code fences earn 3 each. OWASP earns 10, other curated
          repositories 6. Each heading adds 1 up to 5. A topic adds 5. Verify
          manually. See README for signals.
        </p>
      </details>
      <h4>Provenance</h4>
      <p>
        {d.source} · {d.license} · {d.version.slice(0, 9)}
        <br />
        {d.words} words · Indexed {d.updated.slice(0, 10)}
      </p>
      <h4>
        Potential duplicates · {related.filter((x) => x.percent >= 65).length}
      </h4>
      <h4>Related resources</h4>
      {related.slice(0, 12).map((x) => (
        <button
          key={x.b}
          onClick={() => {
            pick([d.id, x.b]);
            go(3);
          }}
        >
          <Columns2 />
          <span>
            {data.docs.find((y) => y.id == x.b)?.title}
            <small>
              {x.percent}% overlap · {x.label}
            </small>
          </span>
        </button>
      ))}
    </section>
  );
}
export function Reader(props: Props) {
  const { data, go, save, page, ids, current } = props;
  const [full, show] = useState<Full[]>([]),
    [locked, lock] = useState(false),
    [headings, compare] = useState(false);
  const owner = useRef<HTMLElement | null>(null),
    timer = useRef<any>(null);
  function sync(a: HTMLElement, p: number) {
    if (!locked || (owner.current && owner.current !== a)) return;
    owner.current = a;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => (owner.current = null), 120);
    document.querySelectorAll("article").forEach((el) => {
      if (el != a) el.scrollTop = p * (el.scrollHeight - el.clientHeight);
    });
  }
  useEffect(() => {
    Promise.all(ids.map((i) => api("doc/" + i))).then(show);
  }, []);
  const multi = page == 3,
    queue = data.docs.filter((d) => !d.status && d.id != current?.id);
  if (!ids.length)
    return (
      <center>
        {multi ? "Choose documents above" : "No resources available"}
      </center>
    );
  if (!full.length) return <center>Opening…</center>;
  return (
    <>
      {multi ? (
        <div className="tools">
          <label>
            <input
              type="checkbox"
              checked={locked}
              onChange={(e) => lock(e.target.checked)}
            />
            Sync scrolling
          </label>
          <button className="outline" onClick={() => compare(!headings)}>
            Headings
          </button>
          {full.flatMap((d, i) =>
            full.slice(i + 1).map((b, j) => {
              const x = d.related.find((x) => x.b == b.id);
              return (
                <small key={d.id + "-" + b.id}>
                  {i + 1}↔{i + j + 2} · {x.label} · {x.percent}% text ·{" "}
                  {x.heading}% headings · topics{" "}
                  {x.common.map(num).join(", ") || "—"}
                </small>
              );
            }),
          )}
        </div>
      ) : (
        <div className="tools">
          <button onClick={() => go(1)}>
            <ChevronLeft />
            Library
          </button>
          <b className="truncate">{current?.title}</b>
          {page == 4 && (
            <button
              className="primary ml-auto"
              disabled={!queue.length}
              onClick={() =>
                go(4, (queue.find((d) => d.id < current!.id) || queue[0]).id)
              }
            >
              Next unreviewed ({queue.length})<ChevronRight />
            </button>
          )}
        </div>
      )}
      <div className={"panes " + (multi ? "multi" : "")}>
        {full.map((f, i) => {
          const d = data.docs.find((x) => x.id == f.id)!;
          return (
            <Panel key={f.id} d={f} docs={data.docs} sync={sync} go={go}>
              {multi && (
                <div className="compare">
                  <b>
                    {i + 1}. {d.title}
                  </b>
                  <small>
                    {d.source} · {data.kinds[d.kind]} · {d.words} words ·{" "}
                    {total(d)}/100
                  </small>
                  <select
                    value={d.status}
                    onChange={(e) => save([d.id], { status: +e.target.value })}
                  >
                    {data.statuses.map((s, j) => (
                      <option key={j} value={j}>
                        {s}
                      </option>
                    ))}
                  </select>
                  {headings && (
                    <div className="toc">
                      {f.heads.map((h, j) => (
                        <p key={j}>{h}</p>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </Panel>
          );
        })}
        {!multi && current && <Details {...props} d={current} full={full[0]} />}
      </div>
    </>
  );
}
