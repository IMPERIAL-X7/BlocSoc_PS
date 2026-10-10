import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";

export const metadata: Metadata = { title: "Problem · Operation Aegis" };

function slug(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");
}

function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (node && typeof node === "object" && "props" in node) return textOf((node as { props: { children?: ReactNode } }).props.children);
  return "";
}

export default function ProblemPage() {
  const md = fs.readFileSync(path.join(process.cwd(), "content", "problem.md"), "utf8");
  const toc = [...md.matchAll(/^(##|###) (.+)$/gm)].map((m) => ({
    level: m[1].length,
    text: m[2].replace(/[`*$\\]/g, ""),
    id: slug(m[2].replace(/[`*$\\]/g, "")),
  }));

  return (
    <main className="mx-auto flex max-w-[1200px] gap-10 px-4 py-10">
      <aside className="sticky top-20 hidden h-[calc(100vh-6rem)] w-60 shrink-0 overflow-y-auto pr-2 lg:block">
        <div className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-mute">Contents</div>
        <nav className="space-y-1 text-sm">
          {toc.map((t) => (
            <a
              key={t.id}
              href={`#${t.id}`}
              className={`block rounded px-2 py-1 text-mute transition hover:bg-panel-2 hover:text-text ${t.level === 3 ? "pl-5 text-[13px]" : "font-medium"}`}
            >
              {t.text}
            </a>
          ))}
        </nav>
      </aside>
      <article className="prose-aegis min-w-0 flex-1">
        <ReactMarkdown
          remarkPlugins={[remarkGfm, remarkMath]}
          rehypePlugins={[rehypeKatex]}
          components={{
            h2: ({ children }) => <h2 id={slug(textOf(children))}>{children}</h2>,
            h3: ({ children }) => <h3 id={slug(textOf(children))}>{children}</h3>,
          }}
        >
          {md}
        </ReactMarkdown>
      </article>
    </main>
  );
}
