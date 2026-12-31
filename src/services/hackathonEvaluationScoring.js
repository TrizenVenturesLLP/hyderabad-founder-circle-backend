export function isEvaluationRubricConfigured(criteria) {
  return (
    criteria.length > 0 &&
    criteria.reduce((sum, criterion) => sum + criterion.maxMarks, 0) === 100
  );
}

export function validateDirectScore(value, required = false) {
  if (value === undefined || value === null || value === "") {
    return required
      ? { error: "A direct score from 0 to 100 is required." }
      : { score: null };
  }
  if (!Number.isInteger(value) || value < 0 || value > 100) {
    return { error: "A direct score must be a whole number from 0 to 100." };
  }
  return { score: value };
}
