import React from "react";

interface MarkdownTextProps {
  content: string;
}

function renderInline(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-50">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[0.88em] text-sky-300"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    if (token.startsWith("*") && token.endsWith("*") && token.length > 2) {
      return (
        <em key={idx} className="italic text-slate-200">
          {token.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={idx}>{token}</React.Fragment>;
  });
}

export const MarkdownText: React.FC<MarkdownTextProps> = ({ content }) => {
  const lines = content.split("\n");
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];
  let listType: "ul" | "ol" | null = null;

  const flushList = (keyPrefix: string) => {
    if (listItems.length === 0) return;
    if (listType === "ol") {
      blocks.push(
        <ol key={`${keyPrefix}-ol`} className="my-2 list-decimal space-y-1.5 pl-5 text-slate-200">
          {listItems.map((item, i) => (
            <li key={i} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ol>
      );
    } else {
      blocks.push(
        <ul key={`${keyPrefix}-ul`} className="my-2 list-disc space-y-1.5 pl-5 text-slate-200">
          {listItems.map((item, i) => (
            <li key={i} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ul>
      );
    }
    listItems = [];
    listType = null;
  };

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
    const orderedMatch = line.match(/^\d+\.\s+(.*)$/);

    if (bulletMatch) {
      if (listType === "ol") flushList(`b-${index}`);
      listType = "ul";
      listItems.push(bulletMatch[1]);
      return;
    }

    if (orderedMatch) {
      if (listType === "ul") flushList(`o-${index}`);
      listType = "ol";
      listItems.push(orderedMatch[1]);
      return;
    }

    flushList(`f-${index}`);

    if (!line) {
      return;
    }

    if (line.startsWith("### ")) {
      blocks.push(
        <h4 key={index} className="mt-3 mb-1 font-display text-base font-semibold text-slate-50">
          {renderInline(line.slice(4))}
        </h4>
      );
      return;
    }

    if (line.startsWith("## ")) {
      blocks.push(
        <h3 key={index} className="mt-3 mb-1.5 font-display text-lg font-semibold text-slate-50">
          {renderInline(line.slice(3))}
        </h3>
      );
      return;
    }

    blocks.push(
      <p key={index} className="my-1.5 leading-relaxed text-slate-200">
        {renderInline(line)}
      </p>
    );
  });

  flushList("end");

  return <div className="space-y-1 text-[15px]">{blocks}</div>;
};
