const descriptionField = {
  type: 'textarea',
  props: { rows: 6, style: { width: '100%', boxSizing: 'border-box', resize: 'vertical' } },
} as const;

export const bilingualDescriptions = {
  description: descriptionField,
  descriptionUk: descriptionField,
};
