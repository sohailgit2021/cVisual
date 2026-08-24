import { CompileError, type Position } from "./ast";

export type TokenType =
  | "ident"
  | "keyword"
  | "number"
  | "string"
  | "char"
  | "punct"
  | "eof";

export interface Token {
  type: TokenType;
  value: string;
  numeric?: number;
  isFloat?: boolean;
  line: number;
  column: number;
}

const KEYWORDS = new Set([
  "int",
  "float",
  "double",
  "char",
  "void",
  "long",
  "short",
  "unsigned",
  "signed",
  "const",
  "if",
  "else",
  "for",
  "while",
  "do",
  "return",
  "break",
  "continue",
  "sizeof",
  "struct",
  "typedef",
  "static",
  "switch",
  "case",
  "default",
]);

// Longest-first so that multi-character operators win.
const PUNCTUATORS = [
  "<<=",
  ">>=",
  "...",
  "->",
  "++",
  "--",
  "<<",
  ">>",
  "<=",
  ">=",
  "==",
  "!=",
  "&&",
  "||",
  "+=",
  "-=",
  "*=",
  "/=",
  "%=",
  "&=",
  "|=",
  "^=",
  "+",
  "-",
  "*",
  "/",
  "%",
  "=",
  "<",
  ">",
  "!",
  "~",
  "&",
  "|",
  "^",
  "?",
  ":",
  ";",
  ",",
  ".",
  "(",
  ")",
  "[",
  "]",
  "{",
  "}",
];

const ESCAPES: Record<string, string> = {
  n: "\n",
  t: "\t",
  r: "\r",
  "0": "\0",
  "\\": "\\",
  "'": "'",
  '"': '"',
};

export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  let line = 1;
  let column = 1;

  const pos = (): Position => ({ line, column });

  const advance = (count = 1) => {
    for (let i = 0; i < count; i += 1) {
      if (source[index] === "\n") {
        line += 1;
        column = 1;
      } else {
        column += 1;
      }
      index += 1;
    }
  };

  while (index < source.length) {
    const char = source[index];

    if (char === "\n" || char === " " || char === "\t" || char === "\r") {
      advance();
      continue;
    }

    // Preprocessor directives are accepted and ignored (headers are implicit).
    if (char === "#") {
      while (index < source.length && source[index] !== "\n") advance();
      continue;
    }

    if (char === "/" && source[index + 1] === "/") {
      while (index < source.length && source[index] !== "\n") advance();
      continue;
    }

    if (char === "/" && source[index + 1] === "*") {
      advance(2);
      while (index < source.length && !(source[index] === "*" && source[index + 1] === "/")) {
        advance();
      }
      advance(2);
      continue;
    }

    if (/[A-Za-z_]/.test(char)) {
      const start = index;
      const startPos = pos();
      while (index < source.length && /[A-Za-z0-9_]/.test(source[index])) advance();
      const value = source.slice(start, index);
      tokens.push({
        type: KEYWORDS.has(value) ? "keyword" : "ident",
        value,
        line: startPos.line,
        column: startPos.column,
      });
      continue;
    }

    if (/[0-9]/.test(char) || (char === "." && /[0-9]/.test(source[index + 1] ?? ""))) {
      const start = index;
      const startPos = pos();
      let isFloat = false;
      while (index < source.length && /[0-9A-Fa-fxX.]/.test(source[index])) {
        if (source[index] === ".") isFloat = true;
        advance();
      }
      while (index < source.length && /[fFuUlL]/.test(source[index])) {
        if (/[fF]/.test(source[index])) isFloat = true;
        advance();
      }
      const raw = source.slice(start, index);
      const cleaned = raw.replace(/[fFuUlL]+$/, "");
      const numeric = cleaned.startsWith("0x") || cleaned.startsWith("0X")
        ? parseInt(cleaned, 16)
        : parseFloat(cleaned);
      if (Number.isNaN(numeric)) {
        throw new CompileError(`Invalid numeric literal '${raw}'`, startPos);
      }
      tokens.push({
        type: "number",
        value: raw,
        numeric,
        isFloat,
        line: startPos.line,
        column: startPos.column,
      });
      continue;
    }

    if (char === '"' || char === "'") {
      const quote = char;
      const startPos = pos();
      advance();
      let value = "";
      while (index < source.length && source[index] !== quote) {
        if (source[index] === "\\") {
          const next = source[index + 1] ?? "";
          value += ESCAPES[next] ?? next;
          advance(2);
        } else {
          value += source[index];
          advance();
        }
      }
      if (index >= source.length) {
        throw new CompileError("Unterminated literal", startPos);
      }
      advance();
      tokens.push({
        type: quote === '"' ? "string" : "char",
        value,
        line: startPos.line,
        column: startPos.column,
      });
      continue;
    }

    const startPos = pos();
    const punct = PUNCTUATORS.find((candidate) => source.startsWith(candidate, index));
    if (!punct) {
      throw new CompileError(`Unexpected character '${char}'`, startPos);
    }
    advance(punct.length);
    tokens.push({
      type: "punct",
      value: punct,
      line: startPos.line,
      column: startPos.column,
    });
  }

  tokens.push({ type: "eof", value: "", line, column });
  return tokens;
}
