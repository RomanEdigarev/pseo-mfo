import { z } from 'zod';

const blocksSchema = z.object({
  introLead: z.string().optional(),
  keyTakeaways: z.array(z.string()).optional(),
  selectionCriteria: z.array(z.string()).optional(),
  comparisonRows: z.array(z.object({ criterion: z.string(), mfcOption: z.string(), courtOption: z.string() })).optional(),
  pitfalls: z.array(z.string()).optional(),
  borrowingPitfalls: z.array(z.string()).optional(),
  steps: z.array(z.string()).optional(),
  cautions: z.array(z.string()).optional(),
  faq: z.array(z.object({ question: z.string(), answer: z.string() })).optional(),
});

interface PageCopy {
  slug: string;
  contentJson: unknown;
}

function normalize(value: string) {
  return value.normalize('NFKC').toLowerCase().replaceAll('ё', 'е').match(/[\p{L}\p{N}]+/gu) ?? [];
}

function shingles(words: string[], size: number) {
  const output = new Set<string>();
  for (let i = 0; i + size <= words.length; i++) output.add(words.slice(i, i + size).join(' '));
  return output;
}

function indexCopy({ slug, contentJson }: PageCopy) {
  const result = blocksSchema.safeParse(contentJson);
  if (!result.success) throw new Error(`Cannot check text blocks for ${slug}`);
  const content = result.data;
  const blocks = new Map<string, string>([
    ['introLead', content.introLead ?? ''],
    ['keyTakeaways', (content.keyTakeaways ?? []).join('\n')],
    ['selectionCriteria', (content.selectionCriteria ?? []).join('\n')],
    ['comparisonRows', (content.comparisonRows ?? []).map(({ criterion, mfcOption, courtOption }) =>
      `${criterion} ${mfcOption} ${courtOption}`).join('\n')],
    ['pitfalls', (content.pitfalls ?? content.borrowingPitfalls ?? []).join('\n')],
    ['steps', (content.steps ?? []).join('\n')],
    ['cautions', (content.cautions ?? []).join('\n')],
    ['faq', (content.faq ?? []).map(({ question, answer }) => `${question} ${answer}`).join('\n')],
  ]);
  for (const [index, item] of (content.faq ?? []).entries()) blocks.set(`faq.answer.${index + 1}`, item.answer);
  for (const [index, item] of (content.pitfalls ?? content.borrowingPitfalls ?? []).entries()) {
    blocks.set(`pitfalls.item.${index + 1}`, item);
  }
  return [...blocks].flatMap(([name, value]) => {
    const words = normalize(value);
    if (words.length < 3) return [];
    return [{ slug, name, category: name.replace(/\.\d+$/u, ''), sets: [shingles(words, 3), shingles(words, 4)] }];
  });
}

export function findDuplicateCopy(incoming: readonly PageCopy[], existing: readonly PageCopy[] = []) {
  const previous = existing.flatMap(indexCopy);
  const duplicates: string[] = [];
  for (const page of incoming) {
    const indexed = indexCopy(page);
    for (const block of indexed) {
      for (const candidate of previous) {
        if (block.category !== candidate.category) continue;
        let score = 0;
        for (const [index, set] of block.sets.entries()) {
          const other = candidate.sets[index];
          if (!set.size || !other?.size) continue;
          let overlap = 0;
          for (const shingle of set) overlap += Number(other.has(shingle));
          score = Math.max(score, overlap / (set.size + other.size - overlap));
        }
        if (score > 0.35) {
          duplicates.push(`${block.slug}/${block.name} ↔ ${candidate.slug}/${candidate.name} (${(score * 100).toFixed(1)}%)`);
        }
      }
    }
    previous.push(...indexed);
  }
  return duplicates;
}

export function assertUniqueCopy(incoming: readonly PageCopy[], existing?: readonly PageCopy[]) {
  const duplicates = findDuplicateCopy(incoming, existing);
  if (duplicates.length) {
    throw new Error(`Duplicate pSEO copy in ${duplicates.length} block pairs:\n${duplicates.slice(0, 20).join('\n')}`);
  }
}
