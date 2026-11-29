export const gearSeason = { type: 'string', enum: ['all-season', 'winter', 'summer'] } as const;
export const gearMaterial = {
  type: 'string',
  enum: ['faux-leather', 'leather', 'textile', 'combined', 'textile-leather'],
} as const;
export const gearSizes = {
  type: 'array',
  uniqueItems: true,
  items: { type: 'string', enum: ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', 'XXXXL'] },
} as const;
export const gearProperties = { gearSeason, gearMaterial, gearSizes };
export type GearFields = {
  gearSeason?: (typeof gearSeason.enum)[number] | null;
  gearMaterial?: (typeof gearMaterial.enum)[number] | null;
  gearSizes?: (typeof gearSizes.items.enum)[number][];
};
