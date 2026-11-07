import { createUseStyles } from "react-jss";
import NavigationStore from "../../../stores/navigation";
import AuthenticationStore from "../../../stores/authentication";

const useLogoStyles = createUseStyles({
  imgDesktop: {
    width: "156px",
    height: "34px",
    color: "#fff",
    fontSize: "24px",
    lineHeight: "34px",
    letterSpacing: "1.8px",
    fontWeight: 900,
    display: "block",
    whiteSpace: "nowrap",
  },
  imgMobile: {
    width: "34px",
    height: "34px",
    display: "none",
    color: "#fff",
    fontSize: "23px",
    lineHeight: "34px",
    fontWeight: 900,
  },
  imgMobileWrapper: { marginLeft: "0" },
  brandLink: {
    display: "inline-flex",
    alignItems: "center",
    color: "inherit",
    textDecoration: "none",
    flex: "0 0 auto",
    "&:hover": { color: "inherit", textDecoration: "none" },
    "&:focus-visible": { outline: "2px solid #fff", outlineOffset: "3px", borderRadius: "2px" },
  },
  col: {
    maxWidth: "none",
    width: "auto",
    display: "flex",
    alignItems: "center",
    gap: "10px",
    flex: "0 0 auto",
  },
  openSideNavMobile: {
    display: "none",
    alignItems: "center",
    justifyContent: "center",
    height: "34px",
    width: "34px",
    flex: "0 0 34px",
    cursor: "pointer",
    color: "#fff",
    background: "transparent",
    border: 0,
    borderRadius: "4px",
    padding: 0,
    "&:hover": { background: "rgba(255,255,255,.15)" },
    "&:focus-visible": { outline: "2px solid #fff", outlineOffset: "2px" },
  },
  "@media(max-width: 1300px)": {
    openSideNavMobile: { display: "inline-flex" },
  },
  "@media(max-width: 991px)": {
    imgDesktop: { display: "none" },
    imgMobile: { display: "block" },
    col: { gap: "8px" },
  },
});

const Logo = () => {
  const s = useLogoStyles();
  const navStore = NavigationStore.useContainer();
  const authStore = AuthenticationStore.useContainer();

  return <div className={s.col + " col-auto"}>
    {authStore.isAuthenticated && <button
      type="button"
      className={s.openSideNavMobile}
      aria-label="Toggle navigation"
      aria-controls="temporia-sidebar"
      aria-expanded={!!navStore.isSidebarOpen}
      onClick={() => navStore.setIsSidebarOpen(!navStore.isSidebarOpen)}
    >
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3 6h18M3 12h18M3 18h18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </button>}
    <a className={s.brandLink} href="/" aria-label="Temporia home">
      <span className={s.imgDesktop}>TEMPORIA</span>
      <span className={s.imgMobileWrapper}><span className={s.imgMobile}>T</span></span>
    </a>
  </div>;
};

export default Logo;
