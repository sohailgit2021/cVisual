import { runProgram } from "@/lib/engine";
import { buildTimeline } from "@/lib/execution/reducer";
import type { ExecutionState } from "@/lib/contracts/state";

export interface TestCase {
  name: string;
  suite: "execution-engine" | "instrumentation" | "visualization" | "security";
  source: string;
  inputs?: string;
  assert: (state: ExecutionState, output: string, raw: ReturnType<typeof runProgram>) => string | null;
}

const milestone = `#include <stdio.h>
int main() {
    int x = 10;
    int y = 20;
    int sum = x + y;
    printf("%d\\n", sum);
    return 0;
}`;

export const TEST_CASES: TestCase[] = [
  {
    name: "variables, arithmetic and printf",
    suite: "execution-engine",
    source: milestone,
    assert: (state, output) =>
      output === "30\n" && state.status === "COMPLETED"
        ? null
        : `expected output "30\\n" and COMPLETED, got ${JSON.stringify(output)} / ${state.status}`,
  },
  {
    name: "variable creation and update events",
    suite: "instrumentation",
    source: milestone,
    assert: (_state, _output, raw) => {
      const created = raw.events.filter((event) => event.type === "VARIABLE_CREATED").length;
      const updated = raw.events.filter((event) => event.type === "VARIABLE_UPDATED").length;
      return created === 3 && updated >= 3
        ? null
        : `expected 3 creations and >=3 updates, got ${created}/${updated}`;
    },
  },
  {
    name: "for loop accumulates",
    suite: "execution-engine",
    source: `int main(){int sum=0;for(int i=0;i<5;i++){sum+=i;}printf("%d",sum);return 0;}`,
    assert: (_state, output) => (output === "10" ? null : `expected 10, got ${output}`),
  },
  {
    name: "function call creates and pops a frame",
    suite: "instrumentation",
    source: `int add(int a,int b){int r=a+b;return r;}
int main(){int s=add(10,20);printf("%d",s);return 0;}`,
    assert: (state, output, raw) => {
      const enters = raw.events.filter((event) => event.type === "FUNCTION_ENTER").length;
      const exits = raw.events.filter((event) => event.type === "FUNCTION_EXIT").length;
      if (output !== "30") return `expected 30, got ${output}`;
      if (enters !== 2 || exits !== 2) return `expected 2 enters/exits, got ${enters}/${exits}`;
      return state.callStack.length === 0 ? null : "call stack was not unwound";
    },
  },
  {
    name: "array element write and traversal",
    suite: "instrumentation",
    source: `int main(){int n[5]={10,20,30,40,50};n[2]=100;int t=0;for(int i=0;i<5;i++){t+=n[i];}printf("%d",t);return 0;}`,
    assert: (_state, output) => (output === "220" ? null : `expected 220, got ${output}`),
  },
  {
    name: "pointer write changes the target variable",
    suite: "instrumentation",
    source: `int main(){int x=10;int *p=&x;*p=50;printf("%d",x);return 0;}`,
    assert: (_state, output, raw) => {
      if (output !== "50") return `expected 50, got ${output}`;
      const created = raw.events.some((event) => event.type === "POINTER_CREATED");
      const deref = raw.events.some((event) => event.type === "POINTER_DEREFERENCED");
      return created && deref ? null : "missing pointer events";
    },
  },
  {
    name: "malloc / free lifecycle",
    suite: "instrumentation",
    source: `int main(){int *p=malloc(sizeof(int));*p=42;printf("%d",*p);free(p);return 0;}`,
    assert: (state, output, raw) => {
      if (output !== "42") return `expected 42, got ${output}`;
      const allocated = raw.events.some((event) => event.type === "MEMORY_ALLOCATED");
      const freed = raw.events.some((event) => event.type === "MEMORY_FREED");
      if (!allocated || !freed) return "missing heap events";
      return state.heap[0]?.state === "freed" ? null : "heap block not marked freed";
    },
  },
  {
    name: "recursion unwinds correctly",
    suite: "execution-engine",
    source: `int f(int n){if(n<=1){return 1;}return n*f(n-1);}
int main(){printf("%d",f(5));return 0;}`,
    assert: (_state, output) => (output === "120" ? null : `expected 120, got ${output}`),
  },
  {
    name: "scanf reads pre-provided integers",
    suite: "execution-engine",
    source: `int main(){int a;int b;scanf("%d %d",&a,&b);printf("%d",a+b);return 0;}`,
    inputs: "7 5",
    assert: (state, output, raw) => {
      const reads = raw.events.filter((event) => event.type === "INPUT_READ");
      return output === "12" && reads.length === 2 && state.inputEntries.length === 2
        ? null
        : `expected scanf output and two input events, got ${JSON.stringify(output)} / ${reads.length}`;
    },
  },
  {
    name: "switch selects a case and honors break",
    suite: "execution-engine",
    source: `int main(){int n=2;switch(n){case 1:printf("one");break;case 2:printf("two");break;default:printf("other");}return 0;}`,
    assert: (_state, output) => (output === "two" ? null : `expected two, got ${output}`),
  },
  {
    name: "timeline reconstruction is deterministic",
    suite: "visualization",
    source: milestone,
    assert: (state, _output, raw) => {
      const again = buildTimeline(raw.events);
      const last = again[again.length - 1];
      return JSON.stringify(last) === JSON.stringify(state)
        ? null
        : "replaying the same events produced a different state";
    },
  },
  {
    name: "event sequence is strictly increasing",
    suite: "visualization",
    source: milestone,
    assert: (_state, _output, raw) =>
      raw.events.every((event, index) => event.sequence === index)
        ? null
        : "event sequence numbers are not contiguous",
  },
  {
    name: "infinite loop is terminated",
    suite: "security",
    source: `int main(){while(1){int a=1;}return 0;}`,
    assert: (state) =>
      state.status === "TIMEOUT" ? null : `expected TIMEOUT, got ${state.status}`,
  },
  {
    name: "huge allocation hits the memory limit",
    suite: "security",
    source: `int main(){int *p=malloc(999999999);return 0;}`,
    assert: (state) =>
      state.status === "MEMORY_LIMIT" || state.status === "RUNTIME_ERROR"
        ? null
        : `expected a memory failure, got ${state.status}`,
  },
  {
    name: "huge output is capped",
    suite: "security",
    source: `int main(){for(int i=0;i<100000;i++){printf("aaaaaaaaaaaaaaaaaaaa");}return 0;}`,
    assert: (state) =>
      state.status === "MEMORY_LIMIT" || state.status === "TIMEOUT"
        ? null
        : `expected output limit, got ${state.status}`,
  },
  {
    name: "unknown function is rejected",
    suite: "security",
    source: `int main(){system("ls");return 0;}`,
    assert: (state) =>
      state.status === "RUNTIME_ERROR" ? null : `expected RUNTIME_ERROR, got ${state.status}`,
  },
  {
    name: "invalid memory access is reported",
    suite: "security",
    source: `int main(){int a[3];a[7]=1;return 0;}`,
    assert: (state) =>
      state.status === "RUNTIME_ERROR" ? null : `expected RUNTIME_ERROR, got ${state.status}`,
  },
  {
    name: "division by zero is reported",
    suite: "execution-engine",
    source: `int main(){int a=1;int b=0;int c=a/b;return 0;}`,
    assert: (state) =>
      state.status === "RUNTIME_ERROR" ? null : `expected RUNTIME_ERROR, got ${state.status}`,
  },
  {
    name: "syntax errors produce diagnostics",
    suite: "execution-engine",
    source: `int main(){int x = ;return 0;}`,
    assert: (state, _output, raw) =>
      state.status === "COMPILE_ERROR" && raw.diagnostics.length > 0
        ? null
        : "expected a compile diagnostic",
  },
];

export function runSelfTests() {
  const results = TEST_CASES.map((testCase) => {
    const started = Date.now();
    try {
      const raw = runProgram(testCase.source, testCase.inputs);
      const timeline = buildTimeline(raw.events);
      const state = timeline[timeline.length - 1];
      const output = state.output
        .filter((entry) => entry.stream === "stdout")
        .map((entry) => entry.text)
        .join("");
      const failure = testCase.assert(state, output, raw);
      return {
        name: testCase.name,
        suite: testCase.suite,
        passed: failure === null,
        message: failure,
        durationMs: Date.now() - started,
      };
    } catch (error) {
      return {
        name: testCase.name,
        suite: testCase.suite,
        passed: false,
        message: error instanceof Error ? error.message : "unknown error",
        durationMs: Date.now() - started,
      };
    }
  });

  return {
    total: results.length,
    passed: results.filter((result) => result.passed).length,
    failed: results.filter((result) => !result.passed).length,
    results,
  };
}
