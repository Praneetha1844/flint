"use client";
import { useEffect, useState } from "react";

export type Token = { content: string; color?: string; fontStyle?: number };

type Highlighter = { codeToTokensBase: (code: string, o: { lang: string; theme: string }) => Token[][] };

const LANGS: Record<string, string> = {
  ts: "typescript", mts: "typescript", cts: "typescript", tsx: "tsx",
  js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "jsx",
  json: "json", css: "css", md: "markdown", py: "python", html: "html",
  sh: "bash", bash: "bash", yml: "yaml", yaml: "yaml",
};

export const langFor = (file: string): string | undefined => LANGS[file.split(".").pop()?.toLowerCase() ?? ""];

let loading: Promise<Highlighter> | undefined;

/** Loads Shiki once, on first use, with a small set of languages and the JavaScript regex engine (no WebAssembly). */
function load(): Promise<Highlighter> {
  return (loading ??= (async () => {
    const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] = await Promise.all([import("shiki/core"), import("shiki/engine/javascript")]);
    return (await createHighlighterCore({
      themes: [import("shiki/themes/github-dark.mjs"), import("shiki/themes/github-light.mjs")],
      langs: [
        import("shiki/langs/typescript.mjs"), import("shiki/langs/tsx.mjs"), import("shiki/langs/javascript.mjs"), import("shiki/langs/jsx.mjs"),
        import("shiki/langs/json.mjs"), import("shiki/langs/css.mjs"), import("shiki/langs/markdown.mjs"), import("shiki/langs/python.mjs"),
        import("shiki/langs/html.mjs"), import("shiki/langs/bash.mjs"), import("shiki/langs/yaml.mjs"),
      ],
      engine: createJavaScriptRegexEngine(),
    })) as unknown as Highlighter;
  })());
}

/**
 * Highlights groups of lines (for example the hunks of a diff, each tokenized on its own so a stray quote in
 * one hunk cannot color the next). Returns undefined until Shiki has loaded or when the language is unknown,
 * and the caller then shows plain text.
 */
export function useHighlight(groups: string[][], lang: string | undefined, theme: "dark" | "light"): Token[][][] | undefined {
  const [out, setOut] = useState<Token[][][]>();
  const key = groups.map((g) => g.join("\n")).join("\u0000");

  useEffect(() => {
    let cancelled = false;
    setOut(undefined);
    if (!lang) return;
    load().then(
      (h) => {
        if (cancelled) return;
        try {
          setOut(groups.map((g) => h.codeToTokensBase(g.join("\n"), { lang, theme: theme === "dark" ? "github-dark" : "github-light" })));
        } catch {
          // an unexpected grammar error just leaves the plain text in place
        }
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
    // `key` stands in for `groups`, which is a new array on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, lang, theme]);

  return out;
}
