export function validText(value, limit = 1000) {
  return typeof value === 'string' && value.length <= limit && !/[\u0000\uD800-\uDFFF]/u.test(value);
}
