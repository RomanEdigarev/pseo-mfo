import { z } from 'zod';

export const otherPartnerNetworks = ['rafinad', 'leads_su', 'other'] as const;
export const partnerNetworks = ['leadgid', ...otherPartnerNetworks] as const;
export const partnerNetwork = z.enum(partnerNetworks);
export type PartnerNetwork = z.infer<typeof partnerNetwork>;
export type OtherPartnerNetwork = typeof otherPartnerNetworks[number];

export const partnerEventId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/);
export const partnerEventStatus = z.enum(['pending', 'approved', 'rejected']);
