import { useEffect } from 'react';
import AuthenticationStore from '../stores/authentication';
import TemporiaLanding from '../components/temporiaLanding';

export default function IndexPage() {
  const auth = AuthenticationStore.useContainer();
  useEffect(() => {
    if (auth.isAuthenticated) window.location.replace('/home');
  }, [auth.isAuthenticated]);
  if (auth.isPending || auth.isAuthenticated) return <div className="temporia-loading"><span/>Loading Temporia</div>;
  return <TemporiaLanding/>;
}
