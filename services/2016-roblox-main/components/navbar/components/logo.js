import { createUseStyles } from "react-jss";
import NavigationStore from "../../../stores/navigation";

const useLogoStyles = createUseStyles({
  col: {
    maxWidth: "180px",
    display: "flex",
    alignItems: "center",
    gap: "12px",
    flex: "0 0 auto",
    whiteSpace: "nowrap",
  },
  menu: {
    display: "inline-flex",
    flexDirection: "column",
    justifyContent: "center",
    alignItems: "center",
    gap: "5px",
    width: "36px",
    height: "34px",
    padding: "6px",
    flex: "0 0 36px",
    cursor: "pointer",
    color: "#fff",
    background: "transparent",
    border: "1px solid rgba(255,255,255,.45)",
    borderRadius: "4px",
    "&:hover": { background: "rgba(255,255,255,.15)" },
    "& span": {
      display: "block",
      width: "20px",
      height: "2px",
      borderRadius: "2px",
      background: "#fff",
    },
  },
  brand: {
    display: "block",
    color: "#fff !important",
    fontSize: "23px",
    lineHeight: "34px",
    letterSpacing: "1.4px",
    fontWeight: 900,
    textDecoration: "none !important",
    "&:hover": { opacity: .92 },
  },
});

const Logo = () => {
  const s = useLogoStyles();
  const navStore = NavigationStore.useContainer();
  return <div className={s.col + " col-2 col-lg-2"}>
    <button type="button" className={s.menu} aria-label="Toggle navigation" aria-expanded={!!navStore.isSidebarOpen} onClick={() => navStore.setIsSidebarOpen(!navStore.isSidebarOpen)}>
      <span /><span /><span />
    </button>
    <a className={s.brand} href="/home" aria-label="Temporia home">TEMPORIA</a>
  </div>;
};

export default Logo;
