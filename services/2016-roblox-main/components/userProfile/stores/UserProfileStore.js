import { useEffect, useState } from "react";
import { createContainer } from "unstated-next";
import getFlag from "../../../lib/getFlag";
import { getFollowersCount, getFollowingsCount, getFriends, getFriendStatus, isAuthenticatedUserFollowingUserId } from "../../../services/friends";
import { getUserGames } from "../../../services/games";
import { getUserGroups } from "../../../services/groups";
import { getPreviousUsernames, getUserInfo, getUserStatus } from "../../../services/users";

const UserProfileStore = createContainer(() => {
  const [userId, setUserId] = useState(null);
  const [username, setUsername] = useState(null);
  const [lastError, setLastError] = useState(null);
  const [userInfo, setUserInfo] = useState(null);
  const [status, setStatus] = useState(null);
  const [previousNames, setPreviousNames] = useState(null);
  const [friends, setFriends] = useState(null);
  const [followersCount, setFollowersCount] = useState(null);
  const [followingsCount, setFollowingsCount] = useState(null);
  const [friendStatus, setFriendStatus] = useState(null);
  const [groups, setGroups] = useState(null);
  const [createdGames, setCreatedGames] = useState(null);
  const [tab, setTab] = useState('About');
  const [isFollowing, setIsFollowing] = useState(null);

  useEffect(() => {
    if (!userId) return undefined;

    let active = true;
    const update = (promise, setter, fallback = null) => {
      Promise.resolve(promise).then(value => {
        if (active) setter(value);
      }).catch(() => {
        if (active && fallback !== undefined) setter(fallback);
      });
    };

    // Clear the previous profile immediately when navigating between users.
    setUsername(null);
    setLastError(null);
    setUserInfo(null);
    setStatus(null);
    setPreviousNames(null);
    setFriends(null);
    setFollowersCount(null);
    setFollowingsCount(null);
    setFriendStatus(null);
    setGroups(null);
    setCreatedGames(null);
    setIsFollowing(null);
    setTab('About');

    update(getUserInfo({ userId }), result => {
      if (!result || !result.id) {
        setLastError('InvalidUserId');
        return;
      }
      setUserInfo(result);
      setUsername(result.name || result.displayName || String(userId));
    }).catch(() => {\n      if (active) setLastError('InvalidUserId');\n    });

    // Each secondary section loads independently; a failure in groups, games,
    // presence, or relationship data must never prevent the main profile rendering.
    update(getPreviousUsernames({ userId }), setPreviousNames, []);
    if (getFlag('userProfileUserStatusEnabled', false)) {
      update(getUserStatus({ userId }), setStatus, null);
    }
    update(getFollowersCount({ userId }), setFollowersCount, 0);
    update(getFollowingsCount({ userId }), setFollowingsCount, 0);
    update(getFriends({ userId }), setFriends, []);
    update(getUserGroups({ userId }), setGroups, []);
    update(getUserGames({ userId, cursor: '' }), result => {
      setCreatedGames(Array.isArray(result?.data) ? result.data : []);
    }, []);

    return () => {
      active = false;
    };
  }, [userId]);

  return {
    userId,
    setUserId,
    lastError,
    setLastError,
    username,
    userInfo,
    status,
    setStatus,
    previousNames,
    setPreviousNames,
    followersCount,
    setFollowersCount,
    followingsCount,
    setFollowingsCount,
    friends,
    setFriends,
    friendStatus,
    setFriendStatus,
    groups,
    setGroups,
    createdGames,
    setCreatedGames,
    tab,
    setTab,
    isFollowing,
    setIsFollowing,
    getFriendStatus: (authenticatedUserId) => {
      getFriendStatus({ authenticatedUserId, userId }).then(setFriendStatus).catch(() => setFriendStatus(null));
    },
  };
});

export default UserProfileStore;