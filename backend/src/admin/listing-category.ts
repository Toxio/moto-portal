import { createElement } from 'react';
import { BasePropertyComponent, type EditPropertyProps } from 'adminjs';

export default function ListingCategory(props: EditPropertyProps) {
  const { property, record } = props;
  if (record.params.type !== 'motorcycle') return null;

  // Switching a part or gear listing to a motorcycle leaves its old category in form state.
  const category = record.params[property.path];
  const hasSectionCategory = category === 'parts' || category === 'gear';
  return createElement(BasePropertyComponent, {
    ...props,
    where: 'edit',
    record: hasSectionCategory
      ? { ...record, params: { ...record.params, [property.path]: null } }
      : record,
    property: { ...property, type: 'reference', reference: 'MotorcycleType', components: {} },
  });
}
