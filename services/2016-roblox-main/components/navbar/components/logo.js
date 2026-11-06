import { createUseStyles } from "react-jss";
import NavigationStore from "../../../stores/navigation";

const useLogoStyles = createUseStyles({
  imgDesktop: {
    width: '156px',
    height: '34px',
    color: '#eafff1',
    fontSize: '24px',
    lineHeight: '34px',
    letterSpacing: '1.8px',
    fontWeight: 900,
    display: 'none',
    '@media(min-width: 1301px)': {
      display: 'block',
    },
  },
  imgMobile: {
    width: '34px',
    height: '34px',
    display: 'block',
    color: '#eafff1',
    fontSize: '23px',
    lineHeight: '34px',
    fontWeight: 900,
    '@media(min-width: 1301px)': {
      display: 'none',
    },
  },
  imgMobileWrapper: {
    marginLeft: '40px',
  },
  col: {
    maxWidth: '140px',
  },
  openSideNavMobile: {
    display: 'none',
    '@media(max-width: 1300px)': {
      display: 'block',
      float: 'left',
      height: '30px',
      width: '30px',
      cursor: 'pointer',
    },
  },
});
const Logo = () => {
  const s = useLogoStyles();
  const navStore = NavigationStore.useContainer();

  return <div className={`${s.col} col-2 col-lg-2`}>
    <div className={s.openSideNavMobile + ' icon-menu'} onClick={() => {
      navStore.setIsSidebarOpen(!navStore.isSidebarOpen);
    }}></div>
    <div className={s.imgDesktop}>TEMPORIA</div>
    <div className={s.imgMobileWrapper}>
      <div className={s.imgMobile}>T</div>
    </div>
  </div>
}

export default Logo;