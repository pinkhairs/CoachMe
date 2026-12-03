import assert from "node:assert/strict";
import { test } from "node:test";
import { generate } from "../src/coach.ts";

test("providers retry transient errors, validate output and report usage", async t => {
  const oldFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = oldFetch; });
  process.env.COACH_MODEL = "test";
  process.env.OPENAI_API_KEY = "test";
  process.env.ANTHROPIC_API_KEY = "test";
  for (const provider of ["openai", "anthropic"]) {
    process.env.COACH_PROVIDER = provider;
    let calls = 0;
    let malformed = false;
    globalThis.fetch = async (input, init) => {
      assert.ok(String(input).includes(provider));
      assert.ok(JSON.parse(String(init?.body)).messages.length);
      if (++calls === 1) return new Response(null, { status: 429, headers: { "retry-after": "0" } });
      const text = JSON.stringify(malformed ? { question: 7 } : { question: "What have you tried?" });
      return Response.json(provider === "openai"
        ? { choices: [{ message: { content: text } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }
        : { content: [{ text }], usage: { input_tokens: 10, output_tokens: 5 } });
    };
    const request = { task: "discover", context: {} };
    assert.deepEqual(await generate(request, usage =>
      assert.deepEqual(usage, { provider, model: "test", task: "discover", input: 10, output: 5 }),
    ), { question: "What have you tried?" });
    assert.equal(calls, 2);
    malformed = true;
    await assert.rejects(generate(request));
  }
});
