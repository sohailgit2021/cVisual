import type { CTypeInfo, ScalarValue } from "@/lib/contracts/events";

export function hexAddress(address: number | null | undefined): string {
  if (address === null || address === undefined) return "0x0";
  return `0x${address.toString(16).toUpperCase().padStart(6, "0")}`;
}

export function formatScalar(value: ScalarValue, type?: CTypeInfo): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string") return value;
  if (!type) return String(value);
  if (type.pointerDepth > 0) return hexAddress(value);
  if (type.kind === "char") {
    const code = Math.trunc(value);
    const printable = code >= 32 && code < 127 ? `'${String.fromCharCode(code)}'` : "";
    return printable ? `${printable} (${code})` : String(code);
  }
  if (type.kind === "float" || type.kind === "double") {
    return Number.isInteger(value) ? value.toFixed(1) : String(Number(value.toFixed(6)));
  }
  return String(Math.trunc(value));
}

export const TONE_CLASSES: Record<
  "execution" | "success" | "change" | "error" | "scope" | "memory",
  { text: string; border: string; bg: string; dot: string }
> = {
  execution: {
    text: "text-[color:var(--color-exec)]",
    border: "border-[color:var(--color-exec)]/40",
    bg: "bg-[color:var(--color-exec)]/10",
    dot: "bg-[color:var(--color-exec)]",
  },
  success: {
    text: "text-[color:var(--color-ok)]",
    border: "border-[color:var(--color-ok)]/40",
    bg: "bg-[color:var(--color-ok)]/10",
    dot: "bg-[color:var(--color-ok)]",
  },
  change: {
    text: "text-[color:var(--color-warn)]",
    border: "border-[color:var(--color-warn)]/40",
    bg: "bg-[color:var(--color-warn)]/10",
    dot: "bg-[color:var(--color-warn)]",
  },
  error: {
    text: "text-[color:var(--color-danger)]",
    border: "border-[color:var(--color-danger)]/40",
    bg: "bg-[color:var(--color-danger)]/10",
    dot: "bg-[color:var(--color-danger)]",
  },
  scope: {
    text: "text-[color:var(--color-scope)]",
    border: "border-[color:var(--color-scope)]/40",
    bg: "bg-[color:var(--color-scope)]/10",
    dot: "bg-[color:var(--color-scope)]",
  },
  memory: {
    text: "text-[color:var(--color-memory)]",
    border: "border-[color:var(--color-memory)]/40",
    bg: "bg-[color:var(--color-memory)]/10",
    dot: "bg-[color:var(--color-memory)]",
  },
};
