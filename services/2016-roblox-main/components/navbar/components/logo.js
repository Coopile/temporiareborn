import { createUseStyles } from "react-jss";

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
  "@media(max-width: 991px)": {
    imgDesktop: { display: "none" },
    imgMobile: { display: "block" },
    col: { gap: "8px" },
  },
});

const Logo = () => {
  const s = useLogoStyles();

  return <div className={s.col + " col-auto"}>
    <a className={s.brandLink} href="/" aria-label="Temporia home">
      <span className={s.imgDesktop}>TEMPORIA</span>
      <span className={s.imgMobileWrapper}><span className={s.imgMobile}>T</span></span>
    </a>
  </div>;
};

export default Logo;
