import { createUseStyles } from "react-jss";
import NavigationStore from "../../../stores/navigation";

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
    "&:hover": { color: "inherit", textDecoration: "none" },
    "&:focus-visible": { outline: "2px solid #fff", outlineOffset: "3px", borderRadius: "2px" },
  },
  col: {
    maxWidth: "180px",
    display: "flex",
    alignItems: "center",
    gap: "12px",
  },
  openSideNavMobile: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    height: "32px",
    width: "34px",
    flex: "0 0 34px",
    cursor: "pointer",
    color: "#fff",
    border: "1px solid rgba(255,255,255,.35)",
    borderRadius: "4px",
    "&:hover": { background: "rgba(255,255,255,.15)" },
  },
});

const Logo = () => {
  const s = useLogoStyles();
  const navStore = NavigationStore.useContainer();
  return <div className={s.col + " col-2 col-lg-2"}>
    <button type="button" className={s.openSideNavMobile + " icon-menu"} aria-label="Toggle navigation" aria-expanded={!!navStore.isSidebarOpen} onClick={() => navStore.setIsSidebarOpen(!navStore.isSidebarOpen)} />
    <a className={s.brandLink} href="/" aria-label="Temporia home">
      <span className={s.imgDesktop}>TEMPORIA</span>
      <span className={s.imgMobileWrapper}><span className={s.imgMobile}>T</span></span>
    </a>
  </div>;
};

export default Logo;
