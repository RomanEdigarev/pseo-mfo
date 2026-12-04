import { describe, expect, it } from 'vitest';
import seedCities from '../../../db/seed-cities.json';
import { getNearbyCities, groupCitiesByRegion } from '../city-directory';

const cities = seedCities.map((city) => ({ slug: city.slug, page: { city } }));

describe('bankruptcy city directory', () => {
  it('includes every supplied city once and keeps cities in the same region together', () => {
    const regions = new Map(groupCitiesByRegion(cities));
    expect([...regions.values()].flat().map(({ slug }) => slug).sort()).toEqual(cities.map(({ slug }) => slug).sort());
    expect(regions.get('Ростовская область')?.map(({ slug }) => slug)).toEqual(['novocherkassk', 'taganrog', 'shakhty']);
  });

  it('links to the closest published cities, including cities across regional borders', () => {
    const miass = cities.find(({ slug }) => slug === 'miass')!;
    expect(getNearbyCities(miass, cities).map(({ slug }) => slug).slice(0, 2)).toEqual(['zlatoust', 'kamensk-uralsky']);
    expect(getNearbyCities(miass, cities.filter(({ slug }) => slug !== 'zlatoust'))[0]?.slug).toBe('kamensk-uralsky');
    expect(getNearbyCities(miass, cities)).toHaveLength(4);
  });

  it('uses same-region links when a new city has no coordinates yet', () => {
    const miass = cities.find(({ slug }) => slug === 'miass')!;
    const addedCity = { slug: 'new-city', page: miass.page };
    expect(getNearbyCities(addedCity, cities).map(({ slug }) => slug)).toEqual(['zlatoust', 'miass']);
  });
});
