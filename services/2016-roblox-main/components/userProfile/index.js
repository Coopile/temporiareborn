import React, { useEffect } from "react";
import { createUseStyles } from "react-jss";
import NotFoundPage from "../../pages/404";
import AuthenticationStore from "../../stores/authentication";
import AdBanner from "../ad/adBanner";
import Avatar from "./components/avatar";
import Collections from "./components/collections";
import Creations from "./components/creations";
import Description from "./components/description";
import Friends from "./components/friends";
import Groups from "./components/groups";
import ProfileHeader from "./components/profileHeader";
import RobloxBadges from "./components/robloxBadges";
import Statistics from "./components/stats";
import Tabs from "./components/tabs";
import TabSection from "./components/tabSection";
import UserProfileStore from "./stores/UserProfileStore";
import Favorites from "./components/favorites";

const useStyles = createUseStyles({
  profileContainer: {
    background: '#e3e3e3',
  },
})

const UserProfile = props => {
  const s = useStyles();

  const store = UserProfileStore.useContainer();
  const auth = AuthenticationStore.useContainer();
  useEffect(() => {
    store.setUserId(props.userId || null);
  }, [props.userId]);

  useEffect(() => {
    if (auth.isPending || !auth.userId || !store.userId) return;
    store.getFriendStatus(auth.userId);
  }, [store.userId, auth.userId, auth.isPending]);

  // The userId is assigned in an effect. During the render immediately after
  // that assignment, the store's loading effect has not run yet; keep the
  // profile in its loading state instead of incorrectly showing the 404 page.
  if (!store.userId || store.isLoading || auth.isPending || (!store.userInfo && !store.lastError)) {
    return <div className='container py-4' role='status'>Loading profile...</div>;
  }
  if (store.lastError || !store.userInfo || store.userInfo.isBanned) {
    return <NotFoundPage/>
  }
  return <div className='container'>
    <AdBanner/>
    <div className={s.profileContainer}>
      <ProfileHeader/>
      <Tabs/>
      <TabSection tab="About">
        <Description/>
        <Avatar userId={store.userId}/>
        <Friends/>
        <Collections userId={store.userId}/>
        <Groups/>
        <Favorites userId={store.userId} />
        <RobloxBadges userId={store.userId}/>
        <Statistics/>
      </TabSection>
      <TabSection tab="Creations">
        <Creations/>
      </TabSection>
    </div>
  </div>
}

export default UserProfile;
