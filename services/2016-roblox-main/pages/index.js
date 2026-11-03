import React, { useEffect } from 'react';
import AuthenticationStore from '../stores/authentication';
import PublicHome from '../components/publicHome';
import Theme2016 from '../components/theme2016';

const IndexPage = () => {
  const auth = AuthenticationStore.useContainer();

  useEffect(() => {
    if (!auth.isPending && auth.isAuthenticated) {
      window.location.replace('/home');
    }
  }, [auth.isPending, auth.isAuthenticated]);

  if (auth.isPending || auth.isAuthenticated) {
    return <div className="container py-5 text-center" aria-live="polite">Loading Temporia...</div>;
  }

  return <Theme2016><PublicHome /></Theme2016>;
};

export const getStaticProps = () => ({
  props: { title: 'Temporia - Play, Create, Make Friends' },
});

export default IndexPage;
