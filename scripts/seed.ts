import '../src/lib/load-env';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { and, eq, like, ne, or } from 'drizzle-orm';
import { DatabaseError } from 'pg';
import { z } from 'zod';
import { geoEntities, offerCategoryEnum, offers } from '../src/db/schema';
import { isBlockedBrandText } from '../src/lib/firewall-guard';

const citySchema = z.object({
  slug: z.string(),
  cityName: z.string(),
  cityPrepositional: z.string(),
  regionName: z.string(),
  population: z.number().int(),
  arbitrationCourtName: z.string(),
  arbitrationCourtAddress: z.string(),
  livingWageRub: z.number().int(),
});

const offerSchema = z.object({
  slug: z.string(),
  category: z.enum(offerCategoryEnum.enumValues),
  title: z.string(),
  badge: z.string().optional(),
  legalEntity: z.string(),
  inn: z.string(),
  erid: z.literal(''),
  minAmountRub: z.number().int(),
  maxAmountRub: z.number().int(),
  minTermDays: z.number().int(),
  maxTermDays: z.number().int(),
  dailyRatePct: z.string(),
  rateText: z.string(),
  pskText: z.string(),
  isZeroPercentFirstLoan: z.boolean(),
  acceptsBadCredit: z.boolean(),
  isRoundTheClock: z.boolean(),
  noPhoneCalls: z.boolean(),
  ageMin: z.number().int(),
  ageMax: z.number().int(),
  approvalRatePct: z.number().int(),
  payoutMethods: z.array(z.enum(['card_mir', 'card_visa_mc', 'sbp', 'yoomoney', 'bank_account'])),
  features: z.array(z.string()),
  affiliateUrl: z.literal(''),
  epcRub: z.string(),
  priorityWeight: z.number().int(),
  isActive: z.literal(false),
});

function readSeed<T>(filename: string, schema: z.ZodType<T>): T {
  const raw = readFileSync(path.join(process.cwd(), 'src/db', filename), 'utf8');
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error(`Invalid JSON in ${filename}`);
  }

  // Inspect decoded strings as well, so JSON escapes cannot hide a blocked brand.
  if (isBlockedBrandText(raw) || isBlockedBrandText(JSON.stringify(data))) {
    throw new Error(`Firewall violation in ${filename}`);
  }

  const result = schema.safeParse(data);
  if (!result.success) {
    throw new Error(`Invalid seed data in ${filename}: ${result.error.issues.map((issue) => issue.path.join('.')).join(', ')}`);
  }
  return result.data;
}

async function seed() {
  const cities = readSeed('seed-cities.json', z.array(citySchema));
  const demoOffers = readSeed('seed-offers.json', z.array(offerSchema));
  const { db } = await import('../src/db');

  try {
    await db.transaction(async (tx) => {
      for (const { slug, ...city } of cities) {
        await tx
          .insert(geoEntities)
          .values({ slug, ...city })
          .onConflictDoUpdate({
            target: geoEntities.slug,
            set: { ...city, updatedAt: new Date() },
            setWhere: or(
              ne(geoEntities.cityName, city.cityName),
              ne(geoEntities.cityPrepositional, city.cityPrepositional),
              ne(geoEntities.regionName, city.regionName),
              ne(geoEntities.population, city.population),
              ne(geoEntities.arbitrationCourtName, city.arbitrationCourtName),
              ne(geoEntities.arbitrationCourtAddress, city.arbitrationCourtAddress),
              ne(geoEntities.livingWageRub, city.livingWageRub),
            ),
          });
      }

      for (const offer of demoOffers) {
        await tx
          .insert(offers)
          .values(offer)
          .onConflictDoUpdate({
            target: offers.slug,
            set: { isActive: false, affiliateUrl: '', erid: '', legalEntity: offer.legalEntity, updatedAt: new Date() },
            setWhere: or(
              // Clean up old seed rows only when both legacy placeholders are still present.
              and(like(offers.affiliateUrl, 'https://cpa-partner.example/click/%'),
                eq(offers.erid, 'REPLACE_WITH_REAL_ERID_FROM_CPA')),
              and(eq(offers.isActive, true), eq(offers.affiliateUrl, ''), eq(offers.erid, '')),
            ),
          });
      }
    });
  } catch (error) {
    // PostgreSQL errors can include raw values from the seed files.
    const code = error instanceof DatabaseError && error.code ? ` (PostgreSQL ${error.code})` : '';
    throw new Error(`Seed transaction failed${code}`);
  } finally {
    await db.$client.end();
  }

  console.log(`Seed complete: ${cities.length} city fixtures, ${demoOffers.length} demo offer fixtures processed.`);
}

seed().catch((error: unknown) => {
  console.error('Seed failed:', error instanceof Error ? error.message : 'Unknown error');
  process.exitCode = 1;
});
