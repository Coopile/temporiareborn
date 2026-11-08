import React, { useEffect, useState } from "react";
import { createUseStyles } from "react-jss";
import AuthenticationStore from "../../stores/authentication";
import LinkEntry from "./components/linkEntry";

const useNavSideBarStyles = createUseStyles({
  container: {
    position: "fixed",
    top: 0,
    left: 0,
    zIndex: 1020,
    height: "100vh",
    maxHeight: "100dvh",
    width: "168px",
    maxWidth: "calc(100vw - 16px)",
    transform: "translateX(0)",
    visibility: "visible",
    pointerEvents: "auto",
    transition: "none",
    boxShadow: "none",
    overflow: "hidden",
    "@media(max-width: 600px)": {
      width: "132px",
    },
  },
  card: {
    boxSizing: "border-box",
    width: "100%",
    height: "100%",
    overflowY: "auto",
    overscrollBehavior: "contain",
    background: "#f6f9f6",
    padding: p => p.top + "px 10px 20px 3px",
    borderRight: "1px solid #cfd9cd",
  },
  username: {
    fontSize: "18px",
    fontWeight: 600,
    padding: "11px 0 5px",
    margin: 0,
    color: "#252525",
    borderBottom: "2px solid #d2ddd0",
    overflowWrap: "anywhere",
    "@media(max-width: 600px)": {
      fontSize: "15px",
    },
  },
  list: {
    paddingTop: "9px",
    "& a": {
      color: "#333",
      textDecoration: "none",
    },
    "& a:hover": {
      color: "#287b3f",
    },
    "& .icon-nav-home, & .icon-nav-profile, & .icon-nav-message, & .icon-nav-friends, & .icon-nav-charactercustomizer, & .icon-nav-inventory, & .icon-nav-trade, & .icon-nav-group, & .icon-nav-forum, & .icon-nav-blog": {
      verticalAlign: "middle",
    },
    "@media(max-width: 600px)": {
      "& p, & span": {
        fontSize: "14px",
      },
    },
  },
  upgradeNowButton: {
    marginTop: "12px",
    marginBottom: 0,
    background: "#278447",
    fontSize: "15px",
    fontWeight: 600,
    width: "100%",
    padding: "9px 8px",
    textAlign: "center",
    color: "#fff",
    borderRadius: "3px",
    "&:hover": { background: "#1f6d38" },
  },
});

const NavSideBar = props => {
  const authStore = AuthenticationStore.useContainer();
  const [top, setTop] = useState(54);
  const s = useNavSideBarStyles({ top });

  useEffect(() => {
    const previousPaddingLeft = document.body.style.paddingLeft;
    const navbar = props.mainNavBarRef && props.mainNavBarRef.current;

    const updateLayout = () => {
      const mobile = window.innerWidth <= 600;
      document.body.style.paddingLeft = mobile ? "132px" : "168px";

      if (navbar) {
        const height = navbar.getBoundingClientRect().height;
        setTop(height > 0 ? Math.ceil(height) : 54);
      }
    };

    updateLayout();
    window.addEventListener("resize", updateLayout);

    return () => {
      window.removeEventListener("resize", updateLayout);
      document.body.style.paddingLeft = previousPaddingLeft;
    };
  }, [props.mainNavBarRef]);

  if (!authStore.isAuthenticated) return null;

  const isStaff = authStore.isStaff;

  return <aside
    id="temporia-sidebar"
    className={s.container}
    aria-hidden="false"
    aria-label="Main navigation"
    role="navigation"
  >
    <div className={s.card}>
      <p className={s.username}>{authStore.username || "Temporia"}</p>
      <div className={s.list}>
        <LinkEntry name="Home" url="/home" icon="icon-nav-home" />
        <LinkEntry name="Profile" url={"/users/" + authStore.userId + "/profile"} icon="icon-nav-profile" />
        <LinkEntry name="Messages" url="/My/Messages" icon="icon-nav-message" count={authStore.notificationCount.messages} />
        <LinkEntry name="Friends" url={"/users/" + authStore.userId + "/friends"} icon="icon-nav-friends" count={authStore.notificationCount.friendRequests} />
        <LinkEntry name="Avatar" url="/My/Character.aspx" icon="icon-nav-charactercustomizer" />
        <LinkEntry name="Inventory" url={"/users/" + authStore.userId + "/inventory"} icon="icon-nav-inventory" />
        <LinkEntry name="Trade" url="/My/Trades.aspx" icon="icon-nav-trade" count={authStore.notificationCount.trades} />
        <LinkEntry name="Groups" url="/My/Groups.aspx" icon="icon-nav-group" />
        <LinkEntry name="Forum" url="/Forum/Default.aspx" icon="icon-nav-forum" />
        <LinkEntry name="Blog" url="/info/blog" icon="icon-nav-blog" />
        {isStaff ? <LinkEntry name="Admin Panel" url="/admin" icon="icon-nav-friends" /> : null}
        <a href="/BuildersClub/Upgrade.ashx"><p className={s.upgradeNowButton}>Upgrade Now</p></a>
      </div>
    </div>
  </aside>;
};

export default NavSideBar;
