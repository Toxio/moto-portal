import { createElement } from 'react';
import { BasePropertyComponent, type EditPropertyProps } from 'adminjs';

export default function EventRejectionReason(props: EditPropertyProps) {
  if (props.record.params.state !== 'rejected') return null;
  return createElement(BasePropertyComponent, {
    ...props,
    where: 'edit',
    property: { ...props.property, components: {} },
  });
}
