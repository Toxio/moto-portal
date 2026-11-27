import { createElement } from 'react';
import { Navigate } from 'react-router-dom';

export default function StaffHome() {
  return createElement(Navigate, { to: '/admin/resources/Listing', replace: true });
}
