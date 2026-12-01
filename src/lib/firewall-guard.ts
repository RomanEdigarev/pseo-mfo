/**
 * Централизованный runtime-предохранитель конфликта интересов.
 * Исключает попадание брендов и офферов работодателя в витрину, сиды и сгенерированный pSEO-контент.
 */

const BLOCKED_BRAND_PATTERNS: readonly RegExp[] = [
  /adengi\.ru/i,
  /\badengi\b/i,
  /(?<![\p{L}\p{N}_])аденьги(?![\p{L}\p{N}_])/iu,
  /альфа[\s-]*деньги/iu,
  /alfa[\s.-]*bank/i,
  /альфа[\s-]*банк/iu,
];

const MISLEADING_PROMISE = /(?:100\s*%\s*(?:одобрени|списани)|без\s+отказа\s+всем|гарантируем\s+выдачу|гарантированн\p{L}*\s+(?:одобрени|списани))/iu;

export function isMisleadingPromiseText(value: string): boolean {
  return MISLEADING_PROMISE.test(value);
}

export function isBlockedBrandText(value: string): boolean {
  return BLOCKED_BRAND_PATTERNS.some((rx) => rx.test(value));
}

export function assertNoBlockedBrands(value: string, contextLabel = 'content'): void {
  for (const rx of BLOCKED_BRAND_PATTERNS) {
    if (rx.test(value)) {
      throw new Error(`Firewall violation in ${contextLabel}: matched blocked brand pattern ${rx.source}`);
    }
  }
}
