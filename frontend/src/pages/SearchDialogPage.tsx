import { Navigate, useSearchParams } from 'react-router-dom';

export default function SearchDialogPage() {
  const [params] = useSearchParams();
  return <Navigate replace to={{ pathname: '/listings', search: params.toString() }} />;
}
