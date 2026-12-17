import React, {
  useState as state,
  useEffect as effect,
  useRef as ref,
} from "react";
import { createRoot } from "react-dom/client";
import {
  Layers,
  LayoutDashboard,
  LibraryBig,
  Network,
  Columns2,
  ListChecks,
  Database,
  PanelLeft,
  Search,
  Sun,
  Moon,
  Download,
  ArrowUpRight,
  ChevronRight,
  FileText,
  GitFork,
  Bookmark,
  Clock3,
  Copy,
  Archive,
  ArrowRight,
  Plus,
  ExternalLink,
  X,
  Globe,
  Check,
  ChevronsUpDown,
  BookOpen,
  RefreshCw,
  SquareTerminal,
  FolderTree,
} from "lucide-react";
import { Reader } from "./reader";
import "./style.css";
export type Doc = {
  id: number;
  sid: number;
  title: string;
  url: string;
  hash: string;
  path: string;
  source: string;
  license: string;
  words: number;
  updated: string;
  version: string;
  kind: number;
  tags: number[];
  status: number;
  scores: number[];
  suggestion: number[];
  excerpt?: string;
  description: string;
};
type Source = {
  id: number;
  name: string;
  url: string;
  enabled: number;
  repo: string;
  sha: string;
  sync: string;
  license: string;
  notice: string;
  checked: string;
};
export type Store = {
  docs: Doc[];
  topics: string[];
  criteria: string[];
  weights: number[];
  kinds: string[];
  statuses: string[];
  sources: Source[];
  pairs: number[][];
  logs: any[];
};
export const num = (i: number) => String(i).padStart(2, "0");
export const total = (d: Doc) =>
  (d.scores || d.suggestion).reduce((a, b) => a + b, 0);
export const keep = (d: Doc) => [1, 2].includes(d.status);
export async function api(url: string, body?: any) {
  const res = await fetch(
    "/api/" + url,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Workbench": "1" },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (!res.ok) throw Error((await res.json()).detail || res.statusText);
  return url == "export" ? res.blob() : res.json();
}
const nav = [
  "Dashboard",
  "Resource library",
  "Topic explorer",
  "Compare",
  "Curation",
  "Sources",
  "Reader",
];
const icons = [
  LayoutDashboard,
  LibraryBig,
  Network,
  Columns2,
  ListChecks,
  Database,
];
const colors = [
  "#b4f177",
  "#8bb7fc",
  "#b6a2fa",
  "#f5bb72",
  "#63d4c4",
  "#fa9490",
  "#94a0af",
];
function App() {
  const [data, set] = state<Store>(),
    [route, routeSet] = state(location.hash.slice(1) || "0"),
    [q, query] = state(""),
    [hits, results] = state<Doc[] | null>(null),
    [light, theme] = state(localStorage.theme == "light"),
    [mini, collapse] = state(innerWidth < 960),
    [sel, pick] = state<number[]>([]),
    [filter, change] = state<any>({}),
    [modal, show] = state(false),
    [msg, toast] = state(""),
    [sort, order] = state(""),
    [group, groupBy] = state("source");
  const input = ref<HTMLInputElement>(null);
  const [page, id] = route.split("/").map(Number);
  const go = (p: number, i?: number) =>
    (location.hash = String(p) + (i == null ? "" : "/" + i));
  function library(f: any = {}, s = "") {
    change(f);
    query(s);
    order("");
    go(1);
  }
  const reload = () => api("state").then(set);
  effect(() => {
    reload();
    window.onhashchange = () => {
      routeSet(location.hash.slice(1) || "0");
      document.querySelector("main")?.scrollTo(0, 0);
    };
    window.onunhandledrejection = (e) => toast(String(e.reason));
    window.onkeydown = (e) => {
      if (e.key == "Escape") {
        show(false);
        input.current?.blur();
      }
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      )
        return;
      if (e.key == "/" || (e.ctrlKey && e.key == "k")) {
        e.preventDefault();
        input.current?.focus();
      }
      if (e.key == "[") collapse((x) => !x);
    };
  }, []);
  effect(() => {
    if (msg) {
      const t = setTimeout(() => toast(""), 5000);
      return () => clearTimeout(t);
    }
  }, [msg]);
  effect(() => {
    let valid = true;
    if (!q) results(null);
    else {
      const t = setTimeout(
        () =>
          api("state?q=" + encodeURIComponent(q)).then((x) => {
            if (valid) results(x.docs);
          }),
        130,
      );
      return () => {
        valid = false;
        clearTimeout(t);
      };
    }
  }, [q, data]);
  if (!data) return <center>{msg || "Opening local library…"}</center>;
  const { docs, topics, sources, kinds, statuses, pairs } = data;
  const stored = docs.filter((d) => d.hash),
    selected = docs.filter(keep),
    unread = docs.filter((d) => !d.status),
    excluded = docs.filter((d) => d.status == 8);
  const active = sources.filter((s) => s.enabled),
    repos = active
      .filter((s) => stored.some((d) => d.sid == s.id))
      .sort((a, b) => count(b) - count(a));
  function count(s: Source) {
    return stored.filter((d) => d.sid == s.id).length;
  }
  const groups = topics.map((t, i) => docs.filter((d) => d.tags.includes(i)));
  const dup = pairs.flat(),
    checked = docs.filter((d) => sel.includes(d.id));
  const current =
    docs.find((d) => d.id == id) ||
    (page == 4 ? unread[0] || docs[0] : undefined);
  const subset = (page == 2 ? groups[id] || [] : q ? hits || [] : docs).filter(
    (d) =>
      (filter.topic == null || d.tags.includes(filter.topic)) &&
      (!filter.sources?.length || filter.sources.includes(d.sid)) &&
      (filter.kind == null || d.kind == filter.kind) &&
      (filter.status == null || d.status == filter.status) &&
      (!filter.special ||
        (filter.special == "Kept" && keep(d)) ||
        (filter.special == "Duplicates" && dup.includes(d.id)) ||
        (filter.special == "Local" && d.hash)),
  );
  function value(d: Doc, k: string) {
    return (
      (
        { kind: kinds[d.kind], tags: topics[d.tags[0]], score: total(d) } as any
      )[k] ?? (d as any)[k]
    );
  }
  if (sort)
    subset.sort(
      (a, b) =>
        String(value(a, sort.replace("-", ""))).localeCompare(
          String(value(b, sort.replace("-", ""))),
          undefined,
          { numeric: true },
        ) * (sort.startsWith("-") ? -1 : 1),
    );
  async function save(ids: number[], changes: any) {
    await api("review", { ids, ...changes });
    await reload();
    toast("Review saved");
  }
  const cover = (
    <section className="cover">
      <h3>
        <FolderTree /> Curriculum coverage{" "}
        <small className="ml-auto">
          {groups.filter((g) => g.length).length} / 16 topics
        </small>
      </h3>
      {groups.map((g, i) => (
        <button
          key={i}
          onClick={() => {
            change({});
            go(2, i);
          }}
        >
          <code>{num(i)}</code>
          <span>{topics[i]}</span>
          <i>
            <b
              style={{
                width:
                  (100 * g.length) /
                    Math.max(1, ...groups.map((x) => x.length)) +
                  "%",
              }}
            />
          </i>
          <strong>{g.length}</strong>
          <ChevronRight />
        </button>
      ))}
    </section>
  );
  function open(d: Doc) {
    go(6, d.id);
  }
  function toggle(ids: number[]) {
    pick(
      ids.every((x) => sel.includes(x))
        ? sel.filter((x) => !ids.includes(x))
        : [...new Set([...sel, ...ids])],
    );
  }
  const table = (rows: Doc[]) => (
    <section className="tablewrap">
      <table>
        <thead>
          <tr>
            <th>
              <input
                aria-label="Select all"
                type="checkbox"
                checked={!!rows.length && rows.every((d) => sel.includes(d.id))}
                onChange={() => toggle(rows.map((d) => d.id))}
              />
            </th>
            {Object.entries({
              title: "Document",
              source: "Source",
              tags: "Topics",
              kind: "Classification",
              words: "Words",
              score: "Quality",
              status: "Review",
              updated: "Indexed",
            }).map(([k, t]) => (
              <th key={k}>
                <button onClick={() => order(sort == k ? "-" + k : k)}>
                  {t}{" "}
                  {sort.replace("-", "") == k ? (
                    sort[0] == "-" ? (
                      "↓"
                    ) : (
                      "↑"
                    )
                  ) : (
                    <ChevronsUpDown />
                  )}
                </button>
              </th>
            ))}
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((d) => (
            <tr key={d.id} className={sel.includes(d.id) ? "chosen" : ""}>
              <td>
                <input
                  type="checkbox"
                  aria-label={"Select " + d.title}
                  checked={sel.includes(d.id)}
                  onChange={() => toggle([d.id])}
                />
              </td>
              <td>
                <button onClick={() => open(d)}>{d.title}</button>
                {d.excerpt && (
                  <small>
                    {d.excerpt
                      .split(/[⟪⟫]/)
                      .map((x, i) => (i % 2 ? <mark key={i}>{x}</mark> : x))}
                  </small>
                )}
              </td>
              <td>{d.source}</td>
              <td>
                {d.tags.map((t) => (
                  <code title={topics[t]} key={t}>
                    {num(t)}
                  </code>
                ))}
              </td>
              <td>{kinds[d.kind]}</td>
              <td>{d.words || "Link"}</td>
              <td title={d.scores ? "Manual" : "Suggested"}>
                {d.scores || d.hash ? (d.scores ? "" : "~") + total(d) : "—"}
              </td>
              <td>
                <small className={keep(d) ? "accent" : ""}>
                  {statuses[d.status]}
                </small>
              </td>
              <td>{d.updated.slice(0, 10)}</td>
              <td>
                <a href={d.url} target="_blank" rel="noreferrer">
                  <ExternalLink />
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <center>No matching resources</center>}
    </section>
  );
  const select = (key: string, label: string, options: string[]) => (
    <select
      aria-label={label}
      value={filter[key] ?? ""}
      onChange={(e) =>
        change({
          ...filter,
          [key]: e.target.value == "" ? undefined : +e.target.value,
        })
      }
    >
      <option value="">{label}</option>
      {options.map((o, i) => (
        <option key={i} value={i}>
          {o}
        </option>
      ))}
    </select>
  );
  const controls = (
    <div className="tools">
      {page == 1 && select("topic", "All topics", topics)}
      <details className="dropdown">
        <summary>Sources {filter.sources?.length || ""} ▾</summary>
        <section>
          {active.map((s) => (
            <label key={s.id}>
              <input
                type="checkbox"
                checked={!!filter.sources?.includes(s.id)}
                onChange={(e) =>
                  change({
                    ...filter,
                    sources: e.target.checked
                      ? [...(filter.sources || []), s.id]
                      : filter.sources.filter((x: number) => x != s.id),
                  })
                }
              />
              {s.name}
            </label>
          ))}
        </section>
      </details>
      {select("kind", "All types", kinds)}
      {select("status", "All statuses", statuses)}
      <button
        onClick={() => {
          change({});
          query("");
          order("");
        }}
      >
        {filter.special || "Reset"} <X />
      </button>
      <small>{subset.length} results</small>
      {sort && <button onClick={() => order("")}>Relevance</button>}
    </div>
  );
  const bulk = !!checked.length && (
    <div className="tools bulk">
      <b>{checked.length} checked</b>
      <select
        aria-label="Bulk review"
        value=""
        onChange={(e) => save(sel, { status: +e.target.value })}
      >
        <option disabled value="">
          Bulk review
        </option>
        {statuses.map((s, i) => (
          <option key={i} value={i}>
            {s}
          </option>
        ))}
      </select>
      <button
        disabled={checked.length < 2 || checked.length > 3}
        onClick={() => go(3)}
      >
        <Columns2 />
        Compare
      </button>
      <button onClick={() => pick([])}>Clear</button>
    </div>
  );
  const stats: any[] = [
    ["Total resources", docs.length, LibraryBig, () => library()],
    ["Imported repos", repos.length, GitFork, () => go(5)],
    ["Selected", selected.length, Bookmark, () => library({ special: "Kept" })],
    ["Unreviewed", unread.length, Clock3, () => library({ status: 0 })],
  ];
  const dashboard = (
    <>
      <div className="stats">
        {stats.map(([title, n, Icon, action], i) => (
          <button key={title} onClick={action}>
            <span>
              <Icon style={{ color: colors[i] }} />
              {title}
              <ArrowUpRight />
            </span>
            <strong>{n}</strong>
          </button>
        ))}
      </div>
      <div className="dash">
        {cover}
        <div className="right">
          <section>
            <h3>
              <Database />
              Imported documents
              <button
                className="ml-auto"
                aria-label="Manage sources"
                onClick={() => go(5)}
              >
                <ArrowUpRight />
              </button>
            </h3>
            <div className="segments">
              {repos.map((s, i) => (
                <b
                  key={s.id}
                  style={{ flex: count(s), background: colors[i % 7] }}
                />
              ))}
            </div>
            {repos.map((s, i) => (
              <button
                className="sourceLine"
                key={s.id}
                onClick={() => library({ sources: [s.id], special: "Local" })}
              >
                <i style={{ background: colors[i % 7] }} />
                {s.name}
                <strong>{count(s)}</strong>
              </button>
            ))}
          </section>
          <section>
            <h3>
              <Clock3 />
              Recently indexed
            </h3>
            {[...stored]
              .sort((a, b) => b.updated.localeCompare(a.updated))
              .slice(0, 5)
              .map((d) => (
                <button key={d.id} className="recent" onClick={() => open(d)}>
                  <FileText />
                  <span>
                    {d.title}
                    <small>{d.source}</small>
                  </span>
                  <ChevronRight />
                </button>
              ))}
          </section>
          <section>
            <button
              className="sourceLine"
              onClick={() => library({ special: "Duplicates" })}
            >
              <Copy /> Potential duplicates<strong>{new Set(dup).size}</strong>
            </button>
            <button
              className="sourceLine"
              onClick={() => library({ status: 8 })}
            >
              <Archive /> Excluded<strong>{excluded.length}</strong>
            </button>
          </section>
        </div>
      </div>
    </>
  );
  return (
    <div className={"app " + (light ? "light " : "") + (mini ? "mini" : "")}>
      <aside>
        <div className="brand">
          <Layers />
          <b>Fieldnotes</b>
          <button title="Close navigation" onClick={() => collapse(true)}>
            <X />
          </button>
        </div>
        <small>Workspace</small>
        {icons.map((Icon, i) => (
          <button
            title={nav[i]}
            key={i}
            className={page == i ? "on" : ""}
            onClick={() => {
              change({});
              query("");
              order("");
              go(i);
              if (innerWidth < 960) collapse(true);
            }}
          >
            <Icon />
            <span>{nav[i]}</span>
            {i == 4 && <code>{unread.length}</code>}
          </button>
        ))}
        <footer>
          <SquareTerminal />
          <span>
            Local workspace
            <small>
              <i /> SQLite connected
            </small>
          </span>
        </footer>
      </aside>
      <div className="workspace">
        <header>
          <button title="Toggle navigation [" onClick={() => collapse(!mini)}>
            <PanelLeft />
          </button>
          <span>Workspace</span>
          <ChevronRight />
          <b>{nav[page]}</b>
          <label className="search">
            <Search />
            <input
              ref={input}
              placeholder="Search resources…"
              value={q}
              onChange={(e) => {
                if (page != 1) library({}, e.target.value);
                else query(e.target.value);
              }}
            />
            <kbd>/</kbd>
          </label>
          <button
            title="Switch theme"
            onClick={() => {
              localStorage.theme = light ? "dark" : "light";
              theme(!light);
            }}
          >
            {light ? <Moon /> : <Sun />}
          </button>
          <button className="outline" onClick={() => show(true)}>
            <Download />
            Export
          </button>
        </header>
        <main key={route}>
          <div className="content">
            {page != 6 && page != 4 && (
              <div className="heading">
                <div>
                  <h1>
                    {page == 2 && topics[id]
                      ? num(id) + " · " + topics[id]
                      : nav[page]}
                  </h1>
                  <p>
                    {
                      [
                        "Web security research and curriculum overview",
                        stored.length +
                          " local documents · " +
                          (docs.length - stored.length) +
                          " linked references",
                        "Explore resources across 16 curriculum topics",
                        "Select two or three resources for side-by-side review",
                        "",
                        active.length +
                          " active sources · GitHub and external references",
                      ][page]
                    }
                  </p>
                </div>
                {page == 0 && (
                  <button className="primary" onClick={() => go(4)}>
                    <ListChecks />
                    Start review
                    <ArrowRight />
                  </button>
                )}
              </div>
            )}
            {page == 0 && dashboard}
            {page == 1 && (
              <>
                {controls}
                {bulk}
                {table(subset)}
              </>
            )}
            {page == 2 &&
              (!topics[id] ? (
                cover
              ) : (
                <>
                  <div className="tools">
                    <select
                      value={id}
                      onChange={(e) => {
                        change({});
                        go(2, +e.target.value);
                      }}
                    >
                      {topics.map((t, i) => (
                        <option key={i} value={i}>
                          {t}
                        </option>
                      ))}
                    </select>
                    <select
                      value={group}
                      onChange={(e) => groupBy(e.target.value)}
                    >
                      <option value="source">By source</option>
                      <option value="kind">By classification</option>
                      <option value="status">By review</option>
                    </select>
                    <button onClick={() => change({ special: "Kept" })}>
                      Selected ({groups[id].filter(keep).length})
                    </button>
                    <button onClick={() => change({ status: 8 })}>
                      Excluded ({groups[id].filter((d) => d.status == 8).length}
                      )
                    </button>
                  </div>
                  <p>
                    Missing coverage ·{" "}
                    {[0, 2, 3, 5, 6, 8]
                      .filter(
                        (k) =>
                          !groups[id].some((d) => d.kind == k && d.status != 8),
                      )
                      .map((k) => kinds[k])
                      .join(", ") || "None"}
                  </p>
                  {controls}
                  {bulk}
                  {Array.from(new Set(subset.map((d) => value(d, group)))).map(
                    (k) => (
                      <div key={k}>
                        <h3>{group == "status" ? statuses[k] : k}</h3>
                        {table(subset.filter((d) => value(d, group) == k))}
                      </div>
                    ),
                  )}
                </>
              ))}
            {page == 5 && <Sources data={data} reload={reload} />}
            {page == 3 && (
              <div className="tools">
                {[0, 1, 2].map((i) => (
                  <select
                    key={i}
                    aria-label={"Document " + (i + 1)}
                    value={sel[i] || ""}
                    onChange={(e) => {
                      let a = sel.slice(0, 3);
                      a[i] = +e.target.value;
                      pick(a.filter(Boolean));
                    }}
                  >
                    <option value="">Choose document {i + 1}</option>
                    {docs
                      .filter((d) => !sel.includes(d.id) || sel[i] == d.id)
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.title} · {d.source}
                        </option>
                      ))}
                  </select>
                ))}
              </div>
            )}
            {[3, 4, 6].includes(page) && (
              <Reader
                key={route + sel.join()}
                {...{ data, page, current, save, go, pick }}
                ids={
                  page == 3
                    ? sel
                        .filter((id) => docs.some((d) => d.id == id))
                        .slice(0, 3)
                    : current
                      ? [current.id]
                      : []
                }
              />
            )}
          </div>
        </main>
      </div>
      {modal && (
        <ExportView
          close={() => show(false)}
          sets={{
            Checked: checked,
            "Selected (keep)": selected,
            "Current results": subset,
            "All active resources": docs,
          }}
        />
      )}
      {msg && <div className="toast">{msg}</div>}
    </div>
  );
}
function ExportView({ close, sets }: any) {
  const [which, choose] = state(
    Object.keys(sets).find((k) => sets[k].length) || "Checked",
  );
  async function download(format: string) {
    const blob = await api("export", {
      format,
      ids: sets[which].map((d: Doc) => d.id),
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "Web-Security-Library." + format;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    close();
  }
  return (
    <div className="overlay">
      <section>
        <h3>
          Export library
          <button onClick={close} className="ml-auto">
            <X />
          </button>
        </h3>
        <select value={which} onChange={(e) => choose(e.target.value)}>
          {Object.keys(sets).map((k) => (
            <option key={k} value={k}>
              {k} ({sets[k].length})
            </option>
          ))}
        </select>
        <p>
          ZIP includes licensed originals by topic with notices and an index.
          Other formats contain links and metadata.
        </p>
        <div className="tools">
          {["zip", "md", "json", "csv"].map((f) => (
            <button
              disabled={!sets[which].length}
              className="outline"
              key={f}
              onClick={() => download(f)}
            >
              {f.toUpperCase()}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
function Sources({ data, reload }: any) {
  const [scan, display] = state<any>(),
    [busy, wait] = state(false),
    [paths, choose] = state<string[]>([]),
    [search, filter] = state("");
  async function check(s: Source, apply = false) {
    wait(true);
    try {
      const result = await api(
        "scan/" + s.id,
        apply ? { paths, confirmed: true, sha: scan.sha } : {},
      );
      display(apply ? null : { ...result, s });
      choose([]);
      filter("");
    } finally {
      await reload();
      wait(false);
    }
  }
  return (
    <>
      <form
        className="tools"
        onSubmit={async (e) => {
          e.preventDefault();
          let f = e.currentTarget;
          let v = Object.fromEntries(new FormData(f));
          await api("source", { ...v, git: v.git == "on" });
          f.reset();
          reload();
        }}
      >
        <input required name="name" placeholder="Source name" />
        <input name="url" type="url" required placeholder="https://…" />
        <input name="description" placeholder="Description" />
        <select name="topic">
          {data.topics.map((t: string, i: number) => (
            <option key={i} value={i}>
              {t}
            </option>
          ))}
        </select>
        <label>
          <input type="checkbox" name="git" /> GitHub
        </label>
        <button className="primary">
          <Plus />
          Register
        </button>
      </form>
      {busy && <p>Contacting GitHub…</p>}
      {scan && (
        <section className="scanner">
          <h3>
            {scan.s.name} · {scan.sha.slice(0, 8)}
            <button onClick={() => display(null)}>
              <X />
            </button>
          </h3>
          <div className="tools">
            <input
              placeholder="Filter Markdown"
              value={search}
              onChange={(e) => filter(e.target.value)}
            />
            <button
              onClick={() =>
                choose(scan.known.filter((p: string) => scan.paths.includes(p)))
              }
            >
              Select indexed
            </button>
            <a
              href={scan.s.url + "/blob/" + scan.sha + "/" + scan.license}
              target="_blank"
              rel="noreferrer"
            >
              Review licence ↗
            </a>
            <button
              className="primary"
              disabled={busy || !paths.length || !scan.license}
              onClick={() => check(scan.s, true)}
            >
              Confirm rights & import {paths.length}
            </button>
          </div>
          <div>
            {scan.paths
              .filter((p: string) =>
                p.toLowerCase().includes(search.toLowerCase()),
              )
              .map((p: string) => (
                <label key={p}>
                  <input
                    type="checkbox"
                    checked={paths.includes(p)}
                    onChange={(e) =>
                      choose(
                        e.target.checked
                          ? [...paths, p]
                          : paths.filter((x) => x != p),
                      )
                    }
                  />
                  {p}
                </label>
              ))}
          </div>
        </section>
      )}
      <section>
        {data.sources.map((s: Source) => (
          <div className="sourceRow" key={s.id}>
            {s.repo ? <GitFork /> : <Globe />}
            <a href={s.url} target="_blank" rel="noreferrer">
              {s.name} ↗
            </a>
            <small>
              {s.notice ? (
                <a
                  href={"/api/notice/" + s.id}
                  target="_blank"
                  rel="noreferrer"
                >
                  {s.license} ↗
                </a>
              ) : (
                s.license
              )}
            </small>
            <small>
              {s.sync} · {s.checked.slice(0, 10)}
            </small>
            {s.repo && (
              <button disabled={busy} onClick={() => check(s)}>
                <RefreshCw />
                Scan
              </button>
            )}
            <button
              onClick={async () => {
                await api("toggle/" + s.id, {});
                reload();
              }}
            >
              {s.enabled ? "Disable" : "Enable"}
            </button>
          </div>
        ))}
      </section>
      <h3>Import history</h3>
      {data.logs.map((l: any, i: number) => (
        <p key={i}>
          {l.stamp} · {data.sources.find((s: Source) => s.id == l.sid)?.name} ·{" "}
          {l.message}
        </p>
      ))}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
