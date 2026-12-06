export function positiveLimit(name, fallback) {
  const value = process.env[name];
  if (value === undefined || value === '') return fallback;
  const limit = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(limit) || limit < 1) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return limit;
}
