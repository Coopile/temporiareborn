import React, { useRef } from "react";
import { createUseStyles } from "react-jss";
import { getTheme, themeType } from "../../services/theme";
import AuthenticationStore from "../../stores/authentication";
import NavigationStore from "../../stores/navigation";
import LoginModalStore from "../../stores/loginModal";
import NavigationStore from "../../stores/navigation";
import NavSideBar from "../navSidebar";
import LoggedInArea from "./components/loggedinArea";
import LoginArea from "./components/loginArea";
import Logo from "./components/logo";
import NavigationLinks from "./components/navigationLinks";
import Search from "./components/search";

const useNavBarStyles = createUseStyles({
  navbar: {
    backgroundColor: p => p.theme === themeType.obc2016 ? '#393939' : '#278447',
    paddingTop: '6px',
    paddingBottom: '3px',
  },
  navContainer: {
    maxWidth: '100%!important',
    paddingTop: '0',
    paddingBottom: '0',
  },
  leftContainer: {

  },
  row: {
    width: '100%',
  },
  wrapper: {
    marginBottom: '40px',
    maxWidth: '100vw',
    overflow: 'auto',
    '@media(max-width: 991px)': {
      marginBottom: '98px',
    }
  },
});

const Navbar = () => {
  const s = useNavBarStyles({
    theme: getTheme(),
  });
  const authStore = AuthenticationStore.useContainer();
  const navigationStore = NavigationStore.useContainer();
  const mainNavBarRef = useRef(null);

  return <div className={s.wrapper + ' navbar-wrapper-main'}>
    <nav className={`navbar fixed-top navbar-expand-lg ${s.navbar}`} ref={mainNavBarRef}>
      <div className={`${s.navContainer} container-fluid temporia-nav-layout`}>
        <div className='temporia-nav-left'>
          {authStore.isAuthenticated && <button type='button' className='temporia-mobile-menu' aria-label={navigationStore.isSidebarOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={navigationStore.isSidebarOpen ? 'true' : 'false'} onClick={() => navigationStore.setIsSidebarOpen(!navigationStore.isSidebarOpen)}><span aria-hidden='true'>☰</span></button>}
          <Logo></Logo>
          <NavigationLinks></NavigationLinks>
          <Search></Search>
        </div>
        <div className='temporia-nav-right'>
          {authStore.isPending ? null : authStore.isAuthenticated ? <LoggedInArea></LoggedInArea> : <LoginArea></LoginArea>}
        </div>
      </div>
    </nav>
    {authStore.isAuthenticated && <NavSideBar mainNavBarRef={mainNavBarRef}></NavSideBar>}
  </div>
}

export default Navbar;