import type { CTypeKind } from "@/lib/contracts/events";

export interface TypeSpec {
  kind: CTypeKind;
  pointerDepth: number;
}

export interface Position {
  line: number;
  column: number;
}

export type Expr =
  | { kind: "NumberLit"; value: number; isFloat: boolean; pos: Position }
  | { kind: "CharLit"; value: number; raw: string; pos: Position }
  | { kind: "StringLit"; value: string; pos: Position }
  | { kind: "Ident"; name: string; pos: Position }
  | { kind: "Assign"; op: string; target: Expr; value: Expr; pos: Position }
  | { kind: "Binary"; op: string; left: Expr; right: Expr; pos: Position }
  | { kind: "Logical"; op: "&&" | "||"; left: Expr; right: Expr; pos: Position }
  | { kind: "Unary"; op: string; operand: Expr; pos: Position }
  | {
      kind: "Update";
      op: "++" | "--";
      prefix: boolean;
      target: Expr;
      pos: Position;
    }
  | { kind: "Call"; callee: string; args: Expr[]; pos: Position }
  | { kind: "Index"; target: Expr; index: Expr; pos: Position }
  | {
      kind: "Ternary";
      condition: Expr;
      whenTrue: Expr;
      whenFalse: Expr;
      pos: Position;
    }
  | { kind: "Cast"; type: TypeSpec; operand: Expr; pos: Position }
  | { kind: "SizeOfType"; type: TypeSpec; pos: Position }
  | { kind: "SizeOfExpr"; operand: Expr; pos: Position };

export interface VarDeclarator {
  name: string;
  type: TypeSpec;
  arrayLength: Expr | null;
  isArray: boolean;
  init: Expr | null;
  initList: Expr[] | null;
  pos: Position;
}

export type Stmt =
  | { kind: "VarDecl"; declarators: VarDeclarator[]; pos: Position }
  | { kind: "ExprStmt"; expression: Expr; pos: Position }
  | { kind: "Block"; body: Stmt[]; pos: Position }
  | {
      kind: "If";
      condition: Expr;
      then: Stmt;
      otherwise: Stmt | null;
      pos: Position;
    }
  | { kind: "While"; condition: Expr; body: Stmt; pos: Position }
  | { kind: "DoWhile"; condition: Expr; body: Stmt; pos: Position }
  | {
      kind: "For";
      init: Stmt | null;
      condition: Expr | null;
      update: Expr | null;
      body: Stmt;
      pos: Position;
    }
  | { kind: "Return"; value: Expr | null; pos: Position }
  | { kind: "Break"; pos: Position }
  | { kind: "Continue"; pos: Position }
  | { kind: "Switch"; expression: Expr; cases: SwitchCase[]; pos: Position }
  | { kind: "Empty"; pos: Position };

export interface SwitchCase {
  value: Expr | null;
  body: Stmt[];
  pos: Position;
}

export interface FunctionDecl {
  name: string;
  returnType: TypeSpec;
  params: { name: string; type: TypeSpec; isArray: boolean }[];
  body: { kind: "Block"; body: Stmt[]; pos: Position };
  pos: Position;
}

export interface TranslationUnit {
  functions: FunctionDecl[];
  globals: { kind: "VarDecl"; declarators: VarDeclarator[]; pos: Position }[];
}

export class CompileError extends Error {
  line: number;
  column: number;

  constructor(message: string, pos: Position) {
    super(message);
    this.name = "CompileError";
    this.line = pos.line;
    this.column = pos.column;
  }
}
