import '../src/lib/load-env';
import { readFile } from 'node:fs/promises';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { offerCategoryEnum, offers } from '../src/db/schema';
import { getOfferPartners, getPartnerPostback, type OfferPartner } from '../src/lib/env';
import { isBlockedBrandText } from '../src/lib/firewall-guard';
import { getPublicMfoOffer, mfoScoringTerms } from '../src/lib/mfo/catalog';
import { offerMetadata } from '../src/lib/offer-metadata';
import { getOfferForPublication } from '../src/lib/offer-publication';

const slug = z.string().max(100).regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/);
const dbInteger = z.number().int().min(0).max(2_147_483_647);
const text = z.string().trim().min(1).max(160);
const term = dbInteger.min(1);

const offerInput = offerMetadata.extend({
  slug,
  category: z.enum(offerCategoryEnum.enumValues),
  title: text,
  legalEntity: text,
  inn: z.string().regex(/^(?!0+$)(?:\d{10}|\d{12})$/),
  minAmountRub: dbInteger,
  maxAmountRub: dbInteger,
  minTermDays: term,
  maxTermDays: term,
  dailyRatePct: z.string().regex(/^\d{1,2}(?:\.\d{1,4})?$/),
  rateText: text,
  pskText: text,
  expectedPayoutRub: z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/).default('0.00'),
  mfoScoringTerms: mfoScoringTerms.strict().optional(),
  isZeroPercentFirstLoan: z.boolean().default(false),
  acceptsBadCredit: z.boolean().default(false),
  isRoundTheClock: z.boolean().default(false),
  noPhoneCalls: z.boolean().default(false),
  ageMin: dbInteger.min(18).max(120).default(18),
  ageMax: dbInteger.min(18).max(120).default(75),
  approvalRatePct: dbInteger.max(100).default(75),
  payoutMethods: z.array(z.enum(['card_mir', 'card_visa_mc', 'sbp', 'yoomoney', 'bank_account'])).default([]),
  priorityWeight: dbInteger.default(100),
}).strict().refine((offer) =>
  (offer.category === 'debit_card' || offer.maxAmountRub >= 1) &&
  offer.minAmountRub <= offer.maxAmountRub &&
  offer.minTermDays <= offer.maxTermDays && offer.ageMin <= offer.ageMax,
);

const batch = z.object({
  offers: z.array(offerInput).max(500).default([]),
  disable: z.array(slug).max(500).default([]),
}).strict().refine(({ offers, disable }) => {
  const slugs = [...offers.map((offer) => offer.slug), ...disable];
  return slugs.length > 0 && new Set(slugs).size === slugs.length;
});

function assertTracking(partner: OfferPartner, position: number): void {
  const { network } = partner;
  const ready = network === undefined || network === 'leadgid'
    ? Boolean(partner.leadgid)
    : Boolean(getPartnerPostback(network));
  if (!ready) throw new Error(`offers[${position}]: missing partner tracking or postback configuration.`);
}

async function loadBatch(filename: string) {
  let raw: string;
  let value: unknown;
  try {
    raw = await readFile(filename, 'utf8');
    value = JSON.parse(raw);
  } catch {
    throw new Error('Cannot read offer manifest as JSON.');
  }
  if (isBlockedBrandText(raw) || isBlockedBrandText(JSON.stringify(value))) throw new Error('Offer manifest failed the firewall.');
  const parsed = batch.safeParse(value);
  if (!parsed.success) {
    const issues = parsed.error.issues.map(({ path, code }) => `${path.join('.') || 'manifest'} (${code})`);
    throw new Error(`Invalid offer manifest: ${issues.join(', ')}.`);
  }

  const partners = getOfferPartners();
  const rows = parsed.data.offers.map((offer, index) => {
    const partner = partners.get(offer.slug);
    if (!partner) throw new Error(`offers[${index}]: missing partner configuration.`);
    assertTracking(partner, index);
    const row = {
      ...offer, erid: partner.erid, affiliateUrl: '', isActive: true,
      cbrRegistryNumber: offer.cbrRegistryNumber ?? null,
      cbrComplaintsPer100k: offer.cbrComplaintsPer100k ?? null,
      termsVerifiedAt: offer.termsVerifiedAt ?? null,
      intentTags: offer.intentTags ?? [],
      approvalProfile: offer.approvalProfile ?? null,
      mfoScoringTerms: offer.mfoScoringTerms ?? null,
    } satisfies typeof offers.$inferInsert;
    const candidate = { ...row, id: 1, epcRub: '0.00' };
    if (row.category === 'mfo') {
      const mfo = getPublicMfoOffer(candidate, partner);
      if (!mfo || Boolean(mfo.firstLoanPromotion) !== row.isZeroPercentFirstLoan ||
          Boolean(row.mfoScoringTerms?.firstLoanPromotion) !== row.isZeroPercentFirstLoan ||
          (row.intentTags.includes('zero_pct') && !mfo.firstLoanPromotion)) {
        throw new Error(`offers[${index}]: invalid MFO publication data or promotion.`);
      }
    } else if (row.mfoScoringTerms || row.isZeroPercentFirstLoan || !getOfferForPublication(candidate, partner)) {
      throw new Error(`offers[${index}]: invalid publication data.`);
    }
    return row;
  });
  return { rows, disable: parsed.data.disable };
}

async function sync() {
  const args = process.argv.slice(2);
  const [filename] = args.filter((arg) => arg !== '--check');
  const check = args.includes('--check');
  if (!filename || filename.startsWith('-') || args.length !== (check ? 2 : 1)) {
    throw new Error('Usage: npm run offer:sync -- [--check] <manifest.json>');
  }
  const { rows, disable } = await loadBatch(filename);
  if (!check) {
    const { db } = await import('../src/db');
    try {
      await db.transaction(async (tx) => {
        const changes = new Map([...rows.map((row) => [row.slug, row] as const), ...disable.map((slug) => [slug, null] as const)]);
        for (const slug of [...changes.keys()].sort()) {
          const row = changes.get(slug);
          if (row) {
            await tx.insert(offers).values(row).onConflictDoUpdate({
              target: offers.slug,
              set: { ...row, updatedAt: new Date() },
            });
          } else {
            // Keep the offer ID and conversion history.
            const [existing] = await tx.update(offers).set({ isActive: false, updatedAt: new Date() })
              .where(eq(offers.slug, slug)).returning({ id: offers.id });
            if (!existing) throw new Error('Offer selected for deactivation was not found.');
          }
        }
      });
    } catch (error) {
      // Database failures can contain row values and must not be copied to logs.
      if (error instanceof Error && error.message === 'Offer selected for deactivation was not found.') throw error;
      throw new Error('Offer sync transaction failed.');
    } finally {
      await db.$client.end();
    }
  }
  console.log(`Offer manifest ${check ? 'validated' : 'applied'}: ${rows.length} upserts, ${disable.length} deactivations.`);
}

sync().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Offer sync failed.');
  process.exitCode = 1;
});
