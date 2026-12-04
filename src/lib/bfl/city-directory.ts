import type { PublishedPage } from '../pseo/page-record';

type CityPage = { slug: string; page: Pick<PublishedPage, 'city'> };
type DirectoryCity = { slug: string; cityName: string; regionName: string };
type Coordinates = readonly [latitude: number, longitude: number];

// GeoNames city centres, rounded to four decimal places. https://www.geonames.org/export/
const coordinates = new Map<string, Coordinates>([
  ['abakan', [53.7154, 91.4259]],
  ['angarsk', [52.5597, 103.9141]],
  ['armavir', [44.9985, 41.1147]],
  ['balakovo', [52.0264, 47.7967]],
  ['biysk', [52.5342, 85.1966]],
  ['bratsk', [56.1325, 101.6142]],
  ['dzerzhinsk', [56.2442, 43.4554]],
  ['kamensk-uralsky', [56.4063, 61.9335]],
  ['kostroma', [57.7664, 40.9283]],
  ['miass', [55.0455, 60.1076]],
  ['nizhnevartovsk', [60.9344, 76.5531]],
  ['novocherkassk', [47.4222, 40.0937]],
  ['orsk', [51.2321, 58.488]],
  ['prokopyevsk', [53.9152, 86.7189]],
  ['pskov', [57.8192, 28.3318]],
  ['rybinsk', [58.0456, 38.8381]],
  ['severodvinsk', [64.5583, 39.8297]],
  ['shakhty', [47.7192, 40.216]],
  ['stary-oskol', [51.3025, 37.8461]],
  ['sterlitamak', [53.6379, 55.9533]],
  ['syktyvkar', [61.6639, 50.8163]],
  ['syzran', [53.1585, 48.4681]],
  ['taganrog', [47.2363, 38.9053]],
  ['velikiy-novgorod', [58.5213, 31.271]],
  ['zlatoust', [55.1718, 59.6547]],
]);

const russian = new Intl.Collator('ru');
const alphabetically = (a: DirectoryCity, b: DirectoryCity) =>
  russian.compare(a.cityName, b.cityName) || a.slug.localeCompare(b.slug);

function publishedCities(entries: readonly CityPage[]): DirectoryCity[] {
  return entries.flatMap(({ slug, page: { city } }) =>
    city ? [{ slug, cityName: city.cityName, regionName: city.regionName }] : [],
  );
}

export function groupCitiesByRegion(entries: readonly CityPage[]) {
  const groups = new Map<string, DirectoryCity[]>();
  for (const city of publishedCities(entries).sort(alphabetically)) {
    const group = groups.get(city.regionName);
    if (group) group.push(city);
    else groups.set(city.regionName, [city]);
  }
  return [...groups].sort(([a], [b]) => russian.compare(a, b));
}

function distanceRank([latA, lonA]: Coordinates, [latB, lonB]: Coordinates) {
  const radians = Math.PI / 180;
  // The haversine term increases with great-circle distance.
  return Math.sin((latB - latA) * radians / 2) ** 2 +
    Math.cos(latA * radians) * Math.cos(latB * radians) * Math.sin((lonB - lonA) * radians / 2) ** 2;
}

export function getNearbyCities(current: CityPage, entries: readonly CityPage[]) {
  const origin = coordinates.get(current.slug);
  return publishedCities(entries).flatMap((city) => {
    if (city.slug === current.slug) return [];
    const destination = coordinates.get(city.slug);
    const distance = origin && destination ? distanceRank(origin, destination) : null;
    if (distance === null && city.regionName !== current.page.city?.regionName) return [];
    return [{ city, distance }];
  }).sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity) || alphabetically(a.city, b.city))
    .slice(0, 4).map(({ city }) => city);
}
