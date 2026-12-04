const scores = [87, 88, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98];

function hash(value: string): number {
  let result = 2_166_136_261;
  for (let index = 0; index < value.length; index++) {
    result = Math.imul(result ^ value.charCodeAt(index), 16_777_619);
  }
  return result >>> 0;
}

export function getOfferListScores(pageSlug: string, offerIds: readonly number[]): number[] {
  if (offerIds.length === 0) return [];

  const firstScore = 94 + hash(`${pageSlug}:first:${offerIds[0]}`) % 5;
  let available = scores.filter((score) => score !== firstScore);

  return [firstScore, ...offerIds.slice(1).map((offerId) => {
    if (available.length === 0) available = [...scores];
    const index = hash(`${pageSlug}:${offerId}`) % available.length;
    const [score] = available.splice(index, 1);
    return score ?? firstScore;
  })];
}
