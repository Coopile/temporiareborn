import '../styles/globals.css';
import '../styles/helpers/textHelpers.css';
import 'bootstrap/dist/css/bootstrap.min.css';
import '../styles/temporia-theme.css';
// Roblox CSS
import '../styles/roblox/icons.css';
import Navbar from '../components/navbar';
import React, {useEffect} from 'react';
import { createUseStyles } from 'react-jss';
import Head from 'next/head';
import Footer from '../components/footer';
import NextNProgress from "nextjs-progressbar";
import LoginModalStore from '../stores/loginModal';
import AuthenticationStore from '../stores/authentication';
import NavigationStore from '../stores/navigation';
import { getTheme, themeType } from '../services/theme';
import MainWrapper from '../components/mainWrapper';
import GlobalAlert from '../components/globalAlert';
import ThumbnailStore from '../stores/thumbnailStore';
import getFlag from '../lib/getFlag';
import Chat from "../components/chat";

const useAuthenticatedContentStyles = createUseStyles({
  content: {
    marginLeft: p => p.authenticated ? "168px" : "0",
    minWidth: 0,
    "@media(max-width: 600px)": {
      marginLeft: p => p.authenticated ? "132px" : "0",
    },
  },
});

const AuthenticatedContent = ({ children }) => {
  const authStore = AuthenticationStore.useContainer();
  const s = useAuthenticatedContentStyles({ authenticated: authStore.isAuthenticated });
  return <div className={s.content}>{children}</div>;
};

function RobloxApp({ Component, pageProps }) {
  useEffect(() => {
    const el = typeof window !== 'undefined' && document.getElementsByTagName('body');
    if (el && el.length) {
      const theme = getTheme();
      const divBackground = theme === themeType.obc2016 ? 'url(/img/Unofficial/obc_theme_2016_bg.png) repeat-x #222224' : document.getElementById('theme-2016-enabled') ? '#e3e3e3' : '#f6f9f6';
      el[0].style.background = divBackground;
    }
  }, [pageProps]);

  return <div>
    <Head>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin={''} />
      <title>{pageProps.title ? `${pageProps.title} | Temporia` : 'Temporia'}</title>
      <link rel='icon' type="image/vnd.microsoft.icon" href='/favicon.ico' />
      <meta name='viewport' content='width=device-width, initial-scale=1' />
    </Head>
    <AuthenticationStore.Provider>
      <LoginModalStore.Provider>
        <NavigationStore.Provider>
          <Navbar/>
        </NavigationStore.Provider>
      </LoginModalStore.Provider>
      <AuthenticatedContent>
        <GlobalAlert />
        <MainWrapper>
          {getFlag('clientSideRenderingEnabled', false) ? <NextNProgress options={{showSpinner: false}} color='#278447' height={2} /> : null}
          <ThumbnailStore.Provider>
            <Component {...pageProps} />
            <Chat />
          </ThumbnailStore.Provider>
        </MainWrapper>
        <Footer/>
      </AuthenticatedContent>
    </AuthenticationStore.Provider>
  </div>
}

export default RobloxApp;
