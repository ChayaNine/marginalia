// Renders a chat answer's Markdown as React elements. [n] markers become
// citation chips via `renderCite`; links open in a new tab, http(s) only.

import { Fragment, type ReactNode } from "react";
import { parseMarkdown, type Block, type Inline } from "@/lib/chat/markdown";
import { cn } from "../ui";

type CiteRenderer = (n: number, key: string) => ReactNode;

function renderInline(nodes: Inline[], renderCite: CiteRenderer, prefix: string): ReactNode[] {
  return nodes.map((node, i) => {
    const key = `${prefix}-${i}`;
    switch (node.type) {
      case "text":
        return <Fragment key={key}>{node.text}</Fragment>;
      case "br":
        return <br key={key} />;
      case "code":
        return (
          <code
            key={key}
            className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[0.88em] text-ink ring-1 ring-inset ring-line"
          >
            {node.text}
          </code>
        );
      case "strong":
        return (
          <strong key={key} className="font-semibold text-ink">
            {renderInline(node.children, renderCite, key)}
          </strong>
        );
      case "em":
        return <em key={key}>{renderInline(node.children, renderCite, key)}</em>;
      case "link":
        return (
          <a
            key={key}
            href={node.href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="font-medium text-brand underline underline-offset-2"
          >
            {renderInline(node.children, renderCite, key)}
          </a>
        );
      case "cite":
        return renderCite(node.n, key);
    }
  });
}

function renderBlock(block: Block, i: number, renderCite: CiteRenderer): ReactNode {
  const key = `b${i}`;
  const inl = (nodes: Inline[], k = key) => renderInline(nodes, renderCite, k);
  switch (block.type) {
    case "p":
      return <p key={key}>{inl(block.children)}</p>;
    case "heading": {
      const size = block.level <= 2 ? "text-lg" : "text-base";
      return (
        <p
          key={key}
          role="heading"
          aria-level={block.level + 1}
          className={cn("pt-1 font-bold tracking-[-0.01em] text-ink", size)}
        >
          {inl(block.children)}
        </p>
      );
    }
    case "ul":
    case "ol": {
      const Tag = block.type === "ul" ? "ul" : "ol";
      return (
        <Tag
          key={key}
          start={block.type === "ol" ? block.start : undefined}
          className={cn(
            "space-y-1.5 pl-5",
            block.type === "ul"
              ? "list-disc marker:text-ink-faint"
              : "list-decimal marker:text-ink-muted",
          )}
        >
          {block.items.map((item, j) => (
            <li
              key={`${key}-${j}`}
              style={item.depth ? { marginLeft: `${item.depth * 1.25}rem` } : undefined}
              className="pl-1"
            >
              {inl(item.children, `${key}-${j}`)}
            </li>
          ))}
        </Tag>
      );
    }
    case "code":
      return (
        <pre
          key={key}
          className="quiet-scroll overflow-x-auto rounded-xl bg-ink px-4 py-3 font-mono text-[13px] leading-relaxed text-white"
        >
          <code>{block.text}</code>
        </pre>
      );
    case "quote":
      return (
        <blockquote key={key} className="border-l-2 border-brand-line pl-3 text-ink-muted">
          {inl(block.children)}
        </blockquote>
      );
    case "hr":
      return <hr key={key} className="border-line" />;
    case "table":
      return (
        <div key={key} className="quiet-scroll overflow-x-auto rounded-xl ring-1 ring-line">
          <table className="w-full text-left text-[14px]">
            <thead className="bg-muted text-ink">
              <tr>
                {block.header.map((cell, j) => (
                  <th key={j} className="px-3 py-2 font-semibold">
                    {inl(cell, `${key}-h${j}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r} className="border-t border-line">
                  {row.map((cell, c) => (
                    <td key={c} className="px-3 py-2 align-top">
                      {inl(cell, `${key}-${r}-${c}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

export function Markdown({
  source,
  renderCite,
  className,
  cursor = false,
}: {
  source: string;
  renderCite: CiteRenderer;
  className?: string;
  /** Show a blinking cursor at the end (while streaming). */
  cursor?: boolean;
}) {
  const blocks = parseMarkdown(source);
  return (
    <div className={cn("space-y-3 text-[15px] leading-[1.7] text-ink/90", className)}>
      {blocks.map((b, i) => renderBlock(b, i, renderCite))}
      {cursor && (
        <span
          aria-hidden="true"
          className="ml-0.5 inline-block h-4 w-[3px] translate-y-0.5 animate-pulse rounded-full bg-brand"
        />
      )}
    </div>
  );
}
