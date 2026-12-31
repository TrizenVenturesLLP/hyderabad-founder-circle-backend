import test from "node:test";
import assert from "node:assert/strict";
import {
  isEvaluationRubricConfigured,
  validateDirectScore,
} from "./hackathonEvaluationScoring.js";

test("accepts a rubric whose active criteria total 100 marks", () => {
  assert.equal(
    isEvaluationRubricConfigured([{ maxMarks: 40 }, { maxMarks: 60 }]),
    true,
  );
});

test("rejects empty or non-100-point rubrics", () => {
  assert.equal(isEvaluationRubricConfigured([]), false);
  assert.equal(isEvaluationRubricConfigured([{ maxMarks: 99 }]), false);
});

test("accepts direct scores at both endpoints", () => {
  assert.deepEqual(validateDirectScore(0, true), { score: 0 });
  assert.deepEqual(validateDirectScore(100, true), { score: 100 });
});

test("rejects missing required, fractional, and out-of-range direct scores", () => {
  assert.deepEqual(validateDirectScore(undefined, true), {
    error: "A direct score from 0 to 100 is required.",
  });
  assert.deepEqual(validateDirectScore(45.5, true), {
    error: "A direct score must be a whole number from 0 to 100.",
  });
  assert.deepEqual(validateDirectScore(-1, true), {
    error: "A direct score must be a whole number from 0 to 100.",
  });
  assert.deepEqual(validateDirectScore(101, true), {
    error: "A direct score must be a whole number from 0 to 100.",
  });
  assert.deepEqual(validateDirectScore(undefined), { score: null });
});
