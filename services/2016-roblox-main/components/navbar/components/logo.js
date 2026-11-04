import React from "react";
import NavigationStore from "../../../stores/navigation";

const Logo = () => {
  const navStore = NavigationStore.useContainer();

  return <div className="temporia-logo-column">
    <button type="button" className="temporia-mobile-menu icon-menu" onClick={() => navStore.setIsSidebarOpen(!navStore.isSidebarOpen)} aria-label={navStore.isSidebarOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={navStore.isSidebarOpen} />
    <a className="temporia-brand" href="/" aria-label="Temporia home">
      <span className="temporia-brand-mark">T</span>
      <span className="temporia-brand-word">Temporia</span>
    </a>
  </div>
}

export default Logo;
