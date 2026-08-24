import {
  CompileError,
  type Expr,
  type FunctionDecl,
  type Position,
  type Stmt,
  type SwitchCase,
  type TranslationUnit,
  type TypeSpec,
  type VarDeclarator,
} from "./ast";
import { tokenize, type Token } from "./lexer";

const BASE_TYPES = new Set(["int", "float", "double", "char", "void", "long", "short"]);
const TYPE_QUALIFIERS = new Set(["const", "unsigned", "signed", "static"]);

export function parse(source: string): TranslationUnit {
  const parser = new Parser(tokenize(source));
  return parser.parseUnit();
}

class Parser {
  private tokens: Token[];
  private index = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.index + offset, this.tokens.length - 1)];
  }

  private pos(token: Token = this.peek()): Position {
    return { line: token.line, column: token.column };
  }

  private next(): Token {
    const token = this.peek();
    if (token.type !== "eof") this.index += 1;
    return token;
  }

  private check(value: string): boolean {
    const token = this.peek();
    return (token.type === "punct" || token.type === "keyword") && token.value === value;
  }

  private match(value: string): boolean {
    if (this.check(value)) {
      this.next();
      return true;
    }
    return false;
  }

  private expect(value: string): Token {
    if (!this.check(value)) {
      throw new CompileError(
        `Expected '${value}' but found '${this.peek().value || "end of file"}'`,
        this.pos(),
      );
    }
    return this.next();
  }

  private isTypeStart(): boolean {
    const token = this.peek();
    return (
      token.type === "keyword" &&
      (BASE_TYPES.has(token.value) || TYPE_QUALIFIERS.has(token.value))
    );
  }

  private parseTypeSpec(): TypeSpec {
    let kind: TypeSpec["kind"] = "int";
    let sawBase = false;
    while (this.peek().type === "keyword") {
      const value = this.peek().value;
      if (TYPE_QUALIFIERS.has(value)) {
        this.next();
        continue;
      }
      if (BASE_TYPES.has(value)) {
        this.next();
        if (value === "long" || value === "short") {
          kind = "int";
        } else {
          kind = value as TypeSpec["kind"];
        }
        sawBase = true;
        continue;
      }
      break;
    }
    if (!sawBase) {
      throw new CompileError("Expected a type name", this.pos());
    }
    let pointerDepth = 0;
    while (this.check("*")) {
      this.next();
      pointerDepth += 1;
    }
    return { kind, pointerDepth };
  }

  parseUnit(): TranslationUnit {
    const unit: TranslationUnit = { functions: [], globals: [] };
    while (this.peek().type !== "eof") {
      if (this.match(";")) continue;
      if (!this.isTypeStart()) {
        throw new CompileError(
          `Unexpected '${this.peek().value}' at top level. Declare a function or a global variable.`,
          this.pos(),
        );
      }
      const startPos = this.pos();
      const baseType = this.parseTypeSpecWithoutPointer();
      let pointerDepth = 0;
      while (this.check("*")) {
        this.next();
        pointerDepth += 1;
      }
      const nameToken = this.peek();
      if (nameToken.type !== "ident") {
        throw new CompileError("Expected an identifier", this.pos());
      }
      this.next();

      if (this.check("(")) {
        unit.functions.push(
          this.parseFunctionRest(
            { kind: baseType, pointerDepth },
            nameToken.value,
            startPos,
          ),
        );
      } else {
        const declarators = this.parseDeclaratorList(
          { kind: baseType, pointerDepth },
          nameToken.value,
          this.pos(nameToken),
        );
        this.expect(";");
        unit.globals.push({ kind: "VarDecl", declarators, pos: startPos });
      }
    }
    if (unit.functions.length === 0) {
      throw new CompileError("No function definitions found. CVisual starts at main().", {
        line: 1,
        column: 1,
      });
    }
    return unit;
  }

  private parseTypeSpecWithoutPointer(): TypeSpec["kind"] {
    const spec = this.parseTypeSpecNoStar();
    return spec;
  }

  private parseTypeSpecNoStar(): TypeSpec["kind"] {
    let kind: TypeSpec["kind"] = "int";
    let sawBase = false;
    while (this.peek().type === "keyword") {
      const value = this.peek().value;
      if (TYPE_QUALIFIERS.has(value)) {
        this.next();
        continue;
      }
      if (BASE_TYPES.has(value)) {
        this.next();
        kind = value === "long" || value === "short" ? "int" : (value as TypeSpec["kind"]);
        sawBase = true;
        continue;
      }
      break;
    }
    if (!sawBase) throw new CompileError("Expected a type name", this.pos());
    return kind;
  }

  private parseFunctionRest(
    returnType: TypeSpec,
    name: string,
    pos: Position,
  ): FunctionDecl {
    this.expect("(");
    const params: FunctionDecl["params"] = [];
    if (!this.check(")")) {
      do {
        if (this.check("void") && this.peek(1).value === ")") {
          this.next();
          break;
        }
        const type = this.parseTypeSpec();
        const paramToken = this.next();
        if (paramToken.type !== "ident") {
          throw new CompileError("Expected a parameter name", this.pos(paramToken));
        }
        let isArray = false;
        if (this.check("[")) {
          this.next();
          if (!this.check("]")) this.parseExpression();
          this.expect("]");
          isArray = true;
        }
        params.push({
          name: paramToken.value,
          type: isArray ? { ...type, pointerDepth: type.pointerDepth + 1 } : type,
          isArray,
        });
      } while (this.match(","));
    }
    this.expect(")");
    if (this.check(";")) {
      // Forward declaration: treat as empty body so calls still resolve later.
      this.next();
      return { name, returnType, params, body: { kind: "Block", body: [], pos }, pos };
    }
    const body = this.parseBlock();
    return { name, returnType, params, body, pos };
  }

  private parseDeclaratorList(
    firstType: TypeSpec,
    firstName: string,
    pos: Position,
  ): VarDeclarator[] {
    const declarators: VarDeclarator[] = [];
    declarators.push(this.parseDeclaratorRest(firstType, firstName, pos));
    while (this.match(",")) {
      let pointerDepth = 0;
      while (this.check("*")) {
        this.next();
        pointerDepth += 1;
      }
      const nameToken = this.next();
      if (nameToken.type !== "ident") {
        throw new CompileError("Expected a variable name", this.pos(nameToken));
      }
      declarators.push(
        this.parseDeclaratorRest(
          { kind: firstType.kind, pointerDepth },
          nameToken.value,
          this.pos(nameToken),
        ),
      );
    }
    return declarators;
  }

  private parseDeclaratorRest(
    type: TypeSpec,
    name: string,
    pos: Position,
  ): VarDeclarator {
    let isArray = false;
    let arrayLength: Expr | null = null;
    if (this.check("[")) {
      this.next();
      isArray = true;
      if (!this.check("]")) arrayLength = this.parseExpression();
      this.expect("]");
    }
    let init: Expr | null = null;
    let initList: Expr[] | null = null;
    if (this.match("=")) {
      if (this.check("{")) {
        this.next();
        initList = [];
        if (!this.check("}")) {
          do {
            if (this.check("}")) break;
            initList.push(this.parseAssignment());
          } while (this.match(","));
        }
        this.expect("}");
      } else {
        init = this.parseAssignment();
      }
    }
    return { name, type, arrayLength, isArray, init, initList, pos };
  }

  private parseBlock(): { kind: "Block"; body: Stmt[]; pos: Position } {
    const pos = this.pos();
    this.expect("{");
    const body: Stmt[] = [];
    while (!this.check("}") && this.peek().type !== "eof") {
      body.push(this.parseStatement());
    }
    this.expect("}");
    return { kind: "Block", body, pos };
  }

  private parseStatement(): Stmt {
    const pos = this.pos();

    if (this.check("{")) return this.parseBlock();
    if (this.match(";")) return { kind: "Empty", pos };

    if (this.isTypeStart()) {
      const type = this.parseTypeSpec();
      const nameToken = this.next();
      if (nameToken.type !== "ident") {
        throw new CompileError("Expected a variable name", this.pos(nameToken));
      }
      const declarators = this.parseDeclaratorList(type, nameToken.value, pos);
      this.expect(";");
      return { kind: "VarDecl", declarators, pos };
    }

    if (this.check("if")) {
      this.next();
      this.expect("(");
      const condition = this.parseExpression();
      this.expect(")");
      const then = this.parseStatement();
      let otherwise: Stmt | null = null;
      if (this.check("else")) {
        this.next();
        otherwise = this.parseStatement();
      }
      return { kind: "If", condition, then, otherwise, pos };
    }

    if (this.check("while")) {
      this.next();
      this.expect("(");
      const condition = this.parseExpression();
      this.expect(")");
      const body = this.parseStatement();
      return { kind: "While", condition, body, pos };
    }

    if (this.check("do")) {
      this.next();
      const body = this.parseStatement();
      this.expect("while");
      this.expect("(");
      const condition = this.parseExpression();
      this.expect(")");
      this.expect(";");
      return { kind: "DoWhile", condition, body, pos };
    }

    if (this.check("for")) {
      this.next();
      this.expect("(");
      let init: Stmt | null = null;
      if (!this.check(";")) {
        if (this.isTypeStart()) {
          const type = this.parseTypeSpec();
          const nameToken = this.next();
          if (nameToken.type !== "ident") {
            throw new CompileError("Expected a variable name", this.pos(nameToken));
          }
          const declarators = this.parseDeclaratorList(type, nameToken.value, pos);
          init = { kind: "VarDecl", declarators, pos };
        } else {
          init = { kind: "ExprStmt", expression: this.parseExpression(), pos };
        }
      }
      this.expect(";");
      const condition = this.check(";") ? null : this.parseExpression();
      this.expect(";");
      const update = this.check(")") ? null : this.parseExpression();
      this.expect(")");
      const body = this.parseStatement();
      return { kind: "For", init, condition, update, body, pos };
    }

    if (this.check("switch")) {
      this.next();
      this.expect("(");
      const expression = this.parseExpression();
      this.expect(")");
      this.expect("{");
      const cases: SwitchCase[] = [];
      while (!this.check("}") && this.peek().type !== "eof") {
        const casePos = this.pos();
        let value: Expr | null;
        if (this.match("case")) {
          value = this.parseExpression();
          this.expect(":");
        } else if (this.match("default")) {
          value = null;
          this.expect(":");
        } else {
          throw new CompileError("Expected case or default", this.pos());
        }
        const body: Stmt[] = [];
        while (!this.check("case") && !this.check("default") && !this.check("}") && this.peek().type !== "eof") {
          body.push(this.parseStatement());
        }
        cases.push({ value, body, pos: casePos });
      }
      this.expect("}");
      return { kind: "Switch", expression, cases, pos };
    }

    if (this.check("return")) {
      this.next();
      const value = this.check(";") ? null : this.parseExpression();
      this.expect(";");
      return { kind: "Return", value, pos };
    }

    if (this.check("break")) {
      this.next();
      this.expect(";");
      return { kind: "Break", pos };
    }

    if (this.check("continue")) {
      this.next();
      this.expect(";");
      return { kind: "Continue", pos };
    }

    const expression = this.parseExpression();
    this.expect(";");
    return { kind: "ExprStmt", expression, pos };
  }

  parseExpression(): Expr {
    let expr = this.parseAssignment();
    while (this.check(",")) {
      this.next();
      const right = this.parseAssignment();
      expr = { kind: "Binary", op: ",", left: expr, right, pos: expr.pos };
    }
    return expr;
  }

  private parseAssignment(): Expr {
    const left = this.parseTernary();
    const token = this.peek();
    const assignOps = ["=", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<=", ">>="];
    if (token.type === "punct" && assignOps.includes(token.value)) {
      this.next();
      const value = this.parseAssignment();
      return { kind: "Assign", op: token.value, target: left, value, pos: left.pos };
    }
    return left;
  }

  private parseTernary(): Expr {
    const condition = this.parseBinary(0);
    if (this.check("?")) {
      this.next();
      const whenTrue = this.parseAssignment();
      this.expect(":");
      const whenFalse = this.parseAssignment();
      return { kind: "Ternary", condition, whenTrue, whenFalse, pos: condition.pos };
    }
    return condition;
  }

  private static readonly PRECEDENCE: string[][] = [
    ["||"],
    ["&&"],
    ["|"],
    ["^"],
    ["&"],
    ["==", "!="],
    ["<", ">", "<=", ">="],
    ["<<", ">>"],
    ["+", "-"],
    ["*", "/", "%"],
  ];

  private parseBinary(level: number): Expr {
    if (level >= Parser.PRECEDENCE.length) return this.parseUnary();
    let left = this.parseBinary(level + 1);
    for (;;) {
      const token = this.peek();
      if (token.type !== "punct" || !Parser.PRECEDENCE[level].includes(token.value)) {
        return left;
      }
      this.next();
      const right = this.parseBinary(level + 1);
      left =
        token.value === "&&" || token.value === "||"
          ? { kind: "Logical", op: token.value, left, right, pos: left.pos }
          : { kind: "Binary", op: token.value, left, right, pos: left.pos };
    }
  }

  private parseUnary(): Expr {
    const token = this.peek();
    const pos = this.pos();

    if (token.type === "punct" && (token.value === "++" || token.value === "--")) {
      this.next();
      const target = this.parseUnary();
      return { kind: "Update", op: token.value as "++" | "--", prefix: true, target, pos };
    }

    if (
      token.type === "punct" &&
      ["-", "+", "!", "~", "*", "&"].includes(token.value)
    ) {
      this.next();
      const operand = this.parseUnary();
      return { kind: "Unary", op: token.value, operand, pos };
    }

    if (token.type === "keyword" && token.value === "sizeof") {
      this.next();
      if (this.check("(")) {
        const save = this.index;
        this.next();
        if (this.isTypeStart()) {
          const type = this.parseTypeSpec();
          this.expect(")");
          return { kind: "SizeOfType", type, pos };
        }
        this.index = save;
      }
      const operand = this.parseUnary();
      return { kind: "SizeOfExpr", operand, pos };
    }

    if (token.type === "punct" && token.value === "(") {
      const save = this.index;
      this.next();
      if (this.isTypeStart()) {
        const type = this.parseTypeSpec();
        if (this.check(")")) {
          this.next();
          const operand = this.parseUnary();
          return { kind: "Cast", type, operand, pos };
        }
      }
      this.index = save;
    }

    return this.parsePostfix();
  }

  private parsePostfix(): Expr {
    let expr = this.parsePrimary();
    for (;;) {
      const token = this.peek();
      if (token.type === "punct" && token.value === "[") {
        this.next();
        const index = this.parseExpression();
        this.expect("]");
        expr = { kind: "Index", target: expr, index, pos: expr.pos };
        continue;
      }
      if (token.type === "punct" && (token.value === "++" || token.value === "--")) {
        this.next();
        expr = {
          kind: "Update",
          op: token.value as "++" | "--",
          prefix: false,
          target: expr,
          pos: expr.pos,
        };
        continue;
      }
      return expr;
    }
  }

  private parsePrimary(): Expr {
    const token = this.peek();
    const pos = this.pos();

    if (token.type === "number") {
      this.next();
      return {
        kind: "NumberLit",
        value: token.numeric ?? 0,
        isFloat: Boolean(token.isFloat),
        pos,
      };
    }

    if (token.type === "string") {
      this.next();
      return { kind: "StringLit", value: token.value, pos };
    }

    if (token.type === "char") {
      this.next();
      return {
        kind: "CharLit",
        value: token.value.charCodeAt(0) || 0,
        raw: token.value,
        pos,
      };
    }

    if (token.type === "ident") {
      this.next();
      if (this.check("(")) {
        this.next();
        const args: Expr[] = [];
        if (!this.check(")")) {
          do {
            args.push(this.parseAssignment());
          } while (this.match(","));
        }
        this.expect(")");
        return { kind: "Call", callee: token.value, args, pos };
      }
      return { kind: "Ident", name: token.value, pos };
    }

    if (token.type === "punct" && token.value === "(") {
      this.next();
      const expr = this.parseExpression();
      this.expect(")");
      return expr;
    }

    throw new CompileError(
      `Unexpected token '${token.value || "end of file"}'`,
      pos,
    );
  }
}
