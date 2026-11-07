import React from "react";
import { createUseStyles } from "react-jss";
import AuthenticationStore from "../../stores/authentication";
import NavigationStore from "../../stores/navigation";
import LinkEntry from "./components/linkEntry";

const useNavSideBarStyles = createUseStyles({
  backdrop: {
    position: "fixed",
    inset: 0,
    zIndex: 998,
    background: "rgba(0,0,0,.28)",
    opacity: p => p.open ? 1 : 0,
    visibility: p => p.open ? "visible" : "hidden",
    transition: "opacity 180ms ease, visibility 180ms ease",
  },
  container: {
    position: "fixed",
    top: 0,
    left: 0,
    zIndex: 999,
    height: "100vh",
    width: "260px",
    maxWidth: "85vw",
    transform: p => p.open ? "translateX(0)" : "translateX(-105%)",
    transition: "transform 220ms ease",
    boxShadow: p => p.open ? "4px 0 18px rgba(0,0,0,.18)" : "none",
  },
  card: {
    width: "100%",
    height: "100%",
    overflowY: "auto",
    background: "#fff",
    padding: p => p.top + "px 16px 20px",
    borderRight: "1px solid #d8e4da",
  },
  username: {
    fontSize: "18px",
    fontWeight: 600,
    paddingTop: "8px",
    paddingBottom: "9px",
    marginBottom: 0,
    color: "#222",
  },
  divider: {
    borderBottom: "1px solid #cbd8ce",
    marginBottom: "8px",
    width: "100%",
  },
  upgradeNowButton: {
    marginTop: "12px",
    background: "#278447",
    fontSize: "15px",
    fontWeight: 600,
    width: "100%",
    padding: "9px 8px",
    textAlign: "center",
    color: "#fff",
    borderRadius: "4px",
    "&:hover": { background: "#1f6d38" },
  },
});

const NavSideBar = props => {
  const authStore = AuthenticationStore.useContainer();
  const navStore = NavigationStore.useContainer();
  const open = !!navStore.isSidebarOpen;
  const top = props.mainNavBarRef.current ? props.mainNavBarRef.current.clientHeight : 0;
  const s = useNavSideBarStyles({ open, top });
  const close = () => navStore.setIsSidebarOpen(false);
  const isStaff = authStore.isStaff;

  return <>
    <div className={s.backdrop} onClick={close} aria-hidden="true" />
    <aside className={s.container} aria-hidden={!open}>
      <div className={s.card}>
        <p className={s.username}>{authStore.username}</p>
        <div className={s.divider} />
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
    </aside>
  </>;
};

export default NavSideBar;
