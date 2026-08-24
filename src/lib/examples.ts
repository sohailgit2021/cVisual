export interface ExampleProgram {
  title: string;
  description: string;
  concept: string;
  difficulty: "beginner" | "intermediate" | "advanced";
  source: string;
}

export const DEFAULT_PROGRAM = `#include <stdio.h>

int main()
{
    int x = 10;
    int y = 20;
    int sum = x + y;

    printf("%d\\n", sum);

    return 0;
}
`;

export const EXAMPLE_PROGRAMS: ExampleProgram[] = [
  {
    title: "Variables and a sum",
    description: "The classic first program: three integers, one addition, one printf.",
    concept: "variables",
    difficulty: "beginner",
    source: DEFAULT_PROGRAM,
  },
  {
    title: "Conditions",
    description: "if / else branching with a comparison the visualizer evaluates for you.",
    concept: "conditions",
    difficulty: "beginner",
    source: `#include <stdio.h>

int main()
{
    int score = 72;

    if (score >= 60)
    {
        printf("pass: %d\\n", score);
    }
    else
    {
        printf("fail: %d\\n", score);
    }

    return 0;
}
`,
  },
  {
    title: "Loops",
    description: "A for loop accumulating a sum, with per-iteration history.",
    concept: "loops",
    difficulty: "beginner",
    source: `#include <stdio.h>

int main()
{
    int sum = 0;

    for (int i = 0; i < 5; i++)
    {
        sum += i;
    }

    printf("sum = %d\\n", sum);
    return 0;
}
`,
  },
  {
    title: "Functions",
    description: "Two stack frames: main() calls add() and receives a return value.",
    concept: "functions",
    difficulty: "beginner",
    source: `#include <stdio.h>

int add(int a, int b)
{
    int result = a + b;
    return result;
}

int main()
{
    int x = 10;
    int y = 20;
    int sum = add(x, y);

    printf("%d\\n", sum);
    return 0;
}
`,
  },
  {
    title: "Arrays",
    description: "Contiguous memory, indexing and element updates.",
    concept: "arrays",
    difficulty: "beginner",
    source: `#include <stdio.h>

int main()
{
    int numbers[5] = {10, 20, 30, 40, 50};

    numbers[2] = 100;

    int total = 0;
    for (int i = 0; i < 5; i++)
    {
        total += numbers[i];
    }

    printf("total = %d\\n", total);
    return 0;
}
`,
  },
  {
    title: "Pointers",
    description: "Addresses, dereferencing and changing a variable through a pointer.",
    concept: "pointers",
    difficulty: "intermediate",
    source: `#include <stdio.h>

int main()
{
    int x = 10;
    int *p = &x;

    printf("x = %d\\n", x);

    *p = 50;

    printf("x = %d\\n", x);
    return 0;
}
`,
  },
  {
    title: "Dynamic memory",
    description: "malloc, writing through the pointer, and free with dangling detection.",
    concept: "dynamic-memory",
    difficulty: "intermediate",
    source: `#include <stdio.h>
#include <stdlib.h>

int main()
{
    int *p = malloc(sizeof(int));

    *p = 42;
    printf("heap value = %d\\n", *p);

    free(p);
    return 0;
}
`,
  },
  {
    title: "Recursion",
    description: "Nested stack frames created and unwound by factorial().",
    concept: "recursion",
    difficulty: "intermediate",
    source: `#include <stdio.h>

int factorial(int n)
{
    if (n <= 1)
    {
        return 1;
    }
    return n * factorial(n - 1);
}

int main()
{
    int result = factorial(5);
    printf("5! = %d\\n", result);
    return 0;
}
`,
  },
];

export const CONCEPTS = [
  { slug: "variables", label: "Variables" },
  { slug: "conditions", label: "Conditions" },
  { slug: "loops", label: "Loops" },
  { slug: "functions", label: "Functions" },
  { slug: "arrays", label: "Arrays" },
  { slug: "pointers", label: "Pointers" },
  { slug: "dynamic-memory", label: "Dynamic Memory" },
  { slug: "recursion", label: "Recursion" },
];

export const CHALLENGES = [
  {
    title: "Compound assignment",
    concept: "variables",
    source: `int main()
{
    int x = 10;
    x += 5;
    return 0;
}
`,
    question: "What will x contain after x += 5?",
    options: ["10", "15", "20", "Error"],
    correctIndex: 1,
    explanation: "x += 5 reads x (10), adds 5 and writes 15 back into the same memory cell.",
  },
  {
    title: "Integer division",
    concept: "variables",
    source: `int main()
{
    int a = 7;
    int b = 2;
    int c = a / b;
    return 0;
}
`,
    question: "What will c contain?",
    options: ["3", "3.5", "4", "Error"],
    correctIndex: 0,
    explanation: "Both operands are int, so C performs integer division and truncates 3.5 to 3.",
  },
  {
    title: "Pointer write",
    concept: "pointers",
    source: `int main()
{
    int x = 10;
    int *p = &x;
    *p = 50;
    return 0;
}
`,
    question: "What will x contain after *p = 50?",
    options: ["10", "50", "The address of x", "Error"],
    correctIndex: 1,
    explanation: "p holds the address of x, so writing through *p writes into x itself.",
  },
  {
    title: "Loop total",
    concept: "loops",
    source: `int main()
{
    int sum = 0;
    for (int i = 0; i < 5; i++)
    {
        sum += i;
    }
    return 0;
}
`,
    question: "What will sum contain after the loop?",
    options: ["4", "10", "15", "5"],
    correctIndex: 1,
    explanation: "The loop adds 0 + 1 + 2 + 3 + 4 = 10; i never reaches 5 because the condition fails first.",
  },
];
