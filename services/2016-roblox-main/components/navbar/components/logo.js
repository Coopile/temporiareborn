import { createUseStyles } from "react-jss";

const useLogoStyles = createUseStyles({
  logo: {
    display: "block",
    width: "132px",
    height: "44px",
    objectFit: "contain",
  },
  mobileLogo: {
    display: "none",
    width: "64px",
    height: "30px",
    objectFit: "contain",
  },
  brandLink: {
    display: "inline-flex",
    alignItems: "center",
    color: "inherit",
    textDecoration: "none",
    flex: "0 0 auto",
    "&:hover": { opacity: 0.92, textDecoration: "none" },
    "&:focus-visible": { outline: "2px solid #f2c400", outlineOffset: "3px", borderRadius: "2px" },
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
    logo: { display: "none" },
    mobileLogo: { display: "block" },
  },
});

const Logo = () => {
  const s = useLogoStyles();
  return <div className={s.col + " col-auto"}>
    <a className={s.brandLink} href="/" aria-label="Clask home">
      <img className={s.logo} src="/img/clask-logo.svg" alt="Clask" />
      <img className={s.mobileLogo} src="/img/clask-logo.svg" alt="Clask" />
    </a>
  </div>;
};

export default Logo;
