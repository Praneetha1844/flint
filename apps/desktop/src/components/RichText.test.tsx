import React from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RichText } from "./RichText";

const html = (text: string, caret = false) => renderToString(<RichText text={text} caret={caret} />);

describe("RichText", () => {
  it("renders a markdown table as a real table with one row per line", () => {
    const out = html("| Project | Files |\n|---|---|\n| Streamforge | 95 |\n| CodeRefactor | 83 |\n");
    expect(out).toContain("<table");
    expect(out.match(/<th[ >]/g)).toHaveLength(2);
    expect(out.match(/<tr[ >]/g)).toHaveLength(3); // header + two rows
    expect(out).toContain("Streamforge");
    expect(out).not.toContain("|---|");
  });

  it("keeps nested lists nested", () => {
    const out = html("- `resume/`:\n  - README.md\n  - base/resume.tex\n- `sources/`:\n  - btech memos.pdf\n");
    expect(out.match(/<ul/g)!.length).toBe(3); // one outer list and two nested ones
    expect(out).toMatch(/<li>[\s\S]*resume\/[\s\S]*<ul>[\s\S]*README\.md[\s\S]*<\/ul>[\s\S]*<\/li>/);
  });

  it("renders inline code inside bold text", () => {
    const out = html("**Inside `projects/` (775 files)**");
    expect(out).toMatch(/<strong>Inside <code>projects\/<\/code> \(775 files\)<\/strong>/);
    expect(out).not.toContain("`");
  });

  it("renders headings, ordered lists, quotes and rules", () => {
    const out = html("## Title\n\n1. one\n2. two\n\n> quoted\n\n---\n");
    expect(out).toContain("<h2");
    expect(out).toContain("<ol");
    expect(out).toContain("<blockquote");
    expect(out).toContain("<hr");
  });

  it("shows a fenced code block with its language and a copy button", () => {
    const out = html("```ts\nconst x = 1;\n```\n");
    expect(out).toContain("codeblock");
    expect(out).toContain("const x = 1;");
    expect(out).toContain(">ts<");
    expect(out).toContain('aria-label="Copy code"');
  });

  it("never renders raw HTML from the agent", () => {
    const out = html('<script>alert(1)</script> and <img src=x onerror="alert(2)">');
    // No real element is created. The text is shown as escaped characters, which the browser displays literally.
    expect(out).not.toContain("<script");
    expect(out).not.toContain("<img");
    expect(out).toContain("&lt;script&gt;");
    expect(out).toContain("&lt;img");
  });

  it("only makes web links clickable, and opens them safely", () => {
    const out = html("[ok](https://example.com) [bad](javascript:alert(1)) [file](file:///C:/secret.txt) [rel](docs/readme.md)");
    expect(out).toContain('href="https://example.com"');
    expect(out).toContain('rel="noopener noreferrer"');
    expect(out).toContain('target="_blank"');
    expect(out).not.toContain("javascript:");
    expect(out).not.toContain("file:///");
    expect(out.match(/<a /g)).toHaveLength(1);
  });

  it("marks the block as streaming only while text is arriving", () => {
    expect(html("hello", true)).toContain("prose streaming");
    expect(html("hello", false)).not.toContain("streaming");
  });
});
