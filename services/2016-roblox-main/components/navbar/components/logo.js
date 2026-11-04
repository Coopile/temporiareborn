import React from "react";
import NavigationStore from "../../../stores/navigation";

const Logo = () => {
  const navStore = NavigationStore.useContainer();

  return <div className="temporia-logo-column">
    <div className="temporia-mobile-menu icon-menu" onClick={() => {
      navStore.setIsSidebarOpen(!navStore.isSidebarOpen);
    }} aria-label="Open navigation" role="button" tabIndex={0}></div>
    <a className="temporia-brand" href="/" aria-label="Temporia home">
      <span className="temporia-brand-mark">T</span>
      <span className="temporia-brand-word">Temporia</span>
    </a>
  </div>
}

export default Logo;
