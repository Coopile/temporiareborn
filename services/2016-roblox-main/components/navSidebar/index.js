import React, { useEffect, useState } from "react";
import { createUseStyles } from "react-jss";
import AuthenticationStore from "../../stores/authentication";
import NavigationStore from "../../stores/navigation";
import LinkEntry from "./components/linkEntry";

const useNavSideBarStyles = createUseStyles({
  backdrop: {
    position: "fixed",
    inset: 0,
    zIndex: 1019,
    background: "rgba(0,0,0,.28)",
    opacity: p => p.open ? 1 : 0,
    visibility: p => p.open ? "visible" : "hidden",
    pointerEvents: p => p.open ? "auto" : "none",
    transition: "opacity 180ms ease, visibility 180ms ease",
  },
  container: {
    position: "fixed",
    top: 0,
    left: 0,
    zIndex: 1020,
    height: "100vh",
    maxHeight: "100dvh",
    width: "168px",
    maxWidth: "calc(100vw - 40px)",
    transform: p => p.open ? "translateX(0)" : "translateX(-105%)",
    visibility: p => p.open ? "visible" : "hidden",
    transition: "transform 200ms ease, visibility 200ms ease",
    boxShadow: p => p.open ? "3px 0 14px rgba(0,0,0,.16)" : "none",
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
  const navStore = NavigationStore.useContainer();
  const open = !!navStore.isSidebarOpen;
  const [top, setTop] = useState(54);
  const s = useNavSideBarStyles({ open, top });
  const close = () => navStore.setIsSidebarOpen(false);

  useEffect(() => {
    const navbar = props.mainNavBarRef && props.mainNavBarRef.current;
    if (!navbar) return undefined;

    const updateTop = () => {
      const height = navbar.getBoundingClientRect().height;
      setTop(height > 0 ? Math.ceil(height) : 54);
    };

    updateTop();
    window.addEventListener("resize", updateTop);
    return () => window.removeEventListener("resize", updateTop);
  }, [props.mainNavBarRef]);

  useEffect(() => {
    if (!open) return undefined;

    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = event => {
      if (event.key === "Escape") close();
    };

    document.addEventListener("keydown", handleKeyDown);
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  if (!authStore.isAuthenticated) return null;

  const isStaff = authStore.isStaff;

  return <>
    <div className={s.backdrop} onClick={close} aria-hidden="true" />
    <aside
      id="temporia-sidebar"
      className={s.container}
      aria-hidden={!open}
      aria-label="Main navigation"
      role="navigation"
    >
      <div className={s.card} onClick={event => {
        if (event.target.closest("a")) close();
      }}>
        <p className={s.username}>{authStore.username || "Temporia"}</p>
        <div className={s.list}>
          <LinkEntry name="Home" url="/home" icon="icon-nav-home" />
          <LinkEntry name="Profile" url={'/users/' + authStore.userId + '/profile'} icon="icon-nav-profile" />
          <LinkEntry name="Messages" url="/My/Messages" icon="icon-nav-message" count={authStore.notificationCount.messages} />
          <LinkEntry name="Friends" url={'/users/' + authStore.userId + '/friends'} icon="icon-nav-friends" count={authStore.notificationCount.friendRequests} />
          <LinkEntry name="Avatar" url="/My/Character.aspx" icon="icon-nav-charactercustomizer" />
          <LinkEntry name="Inventory" url={'/users/' + authStore.userId + '/inventory'} icon="icon-nav-inventory" />
          <LinkEntry name="Trade" url="/My/Trades.aspx" icon="icon-nav-trade" count={authStore.notificationCount.trades} />
          <LinkEntry name="Groups" url="/My/Groups.aspx" icon="icon-nav-group" />
          <LinkEntry name="Forum" url="/Forum/Default.aspx" icon="icon-nav-forum" />
          <LinkEntry name="Blog" url="/info/blog" icon="icon-nav-blog" />
          {isStaff ? <LinkEntry name="Admin Panel" url="/admin" icon="icon-nav-friends" /> : null}
          <a href="/BuildersClub/Upgrade.ashx"><p className={s.upgradeNowButton}>Upgrade Now</p></a>
        </div>
      </div>
    </aside>
  </>;
};

export default NavSideBar;
