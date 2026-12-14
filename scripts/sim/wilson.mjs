/** z for a two-sided 95% interval. */
const Z_95 = 1.959963984540054;

/**
 * Wilson score interval for a binomial rate.
 * WHY Wilson and not p ± z·sqrt(p(1-p)/n): the plain interval collapses to zero width at 0% and
 * 100%, which are common balance results ("never dies"), and can leave [0, 1]. Wilson stays inside
 * [0, 1] and keeps a real width at the edges.
 *
 * @param {number} successes Fights that met the condition (for example wins).
 * @param {number} trials Total fights.
 * @returns {{ low: number, high: number }}
 */
export function wilsonInterval(successes, trials) {
  if (trials <= 0) return { low: 0, high: 1 };
  const rate = successes / trials;
  const zSquared = Z_95 * Z_95;
  const denominator = 1 + zSquared / trials;
  const center = (rate + zSquared / (2 * trials)) / denominator;
  const halfWidth = (Z_95 * Math.sqrt((rate * (1 - rate)) / trials + zSquared / (4 * trials * trials))) / denominator;
  return { low: Math.max(0, center - halfWidth), high: Math.min(1, center + halfWidth) };
}

/**
 * Formats a fraction as a right-aligned whole percent ("  7%", " 45%", "100%").
 * WHY fixed width: the sim tables align columns by padding, so every percent takes four characters.
 *
 * @param {number} value Fraction in [0, 1].
 * @returns {string}
 */
export function percent(value) {
  return `${Math.round(value * 100)}%`.padStart(4);
}

/**
 * Formats a rate with its Wilson 95% interval, the one way the protocol quotes win and death rates.
 *
 * @param {number} successes Fights that met the condition.
 * @param {number} trials Total fights.
 * @returns {string} For example " 45% [ 36%- 55%]".
 */
export function intervalText(successes, trials) {
  const { low, high } = wilsonInterval(successes, trials);
  return `${percent(successes / trials)} [${percent(low)}-${percent(high)}]`;
}
