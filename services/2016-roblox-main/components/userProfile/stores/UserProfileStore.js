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
  const [isLoading, setIsLoading] = useState(false);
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
    if (!userId) {
      setIsLoading(false);
      return;
    }

    const requestedUserId = Number(userId);
    if (!Number.isSafeInteger(requestedUserId) || requestedUserId <= 0) {
      setUserInfo(null);
      setUsername(null);
      setLastError('InvalidUserId');
      setIsLoading(false);
      return;
    }

    let active = true;
    setIsLoading(true);
    setLastError(null);
    setUserInfo(null);
    setUsername(null);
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

    getUserInfo({ userId }).then(result => {
      if (!active) return;
      // Never render a fallback or mismatched account as the requested profile.
      // A successful HTTP response alone does not prove this user ID exists.
      if (!result || typeof result !== 'object' ||
          !Number.isSafeInteger(Number(result.id)) ||
          Number(result.id) !== requestedUserId ||
          typeof result.name !== 'string' || !result.name.trim()) {
        throw new Error('User endpoint returned an invalid or mismatched profile.');
      }
      setUserInfo(result);
      setUsername(result.name);
    }).catch(() => {
      if (active) setLastError('InvalidUserId');
    }).finally(() => {
      if (active) setIsLoading(false);
    });

    getPreviousUsernames({ userId }).then(value => {
      if (active) setPreviousNames(value);
    }).catch(() => {});
    if (getFlag('userProfileUserStatusEnabled', false)) {
      getUserStatus({ userId }).then(value => {
        if (active) setStatus(value);
      }).catch(() => {});
    }
    getFollowersCount({ userId }).then(value => {
      if (active) setFollowersCount(value);
    }).catch(() => {});
    getFollowingsCount({ userId }).then(value => {
      if (active) setFollowingsCount(value);
    }).catch(() => {});
    getFriends({ userId }).then(value => {
      if (active) setFriends(Array.isArray(value) ? value : []);
    }).catch(() => {});
    getUserGroups({ userId }).then(value => {
      if (active) setGroups(Array.isArray(value) ? value : []);
    }).catch(() => {});
    getUserGames({ userId, cursor: '' }).then(value => {
      if (active) setCreatedGames(value && Array.isArray(value.data) ? value.data : []);
    }).catch(() => {
      if (active) setCreatedGames([]);
    });
    isAuthenticatedUserFollowingUserId({ userId }).then(value => {
      if (active) setIsFollowing(value);
    }).catch(() => {});

    return () => {
      active = false;
    };
  }, [userId]);

  return {
    userId,
    setUserId,

    lastError,
    setLastError,
    isLoading,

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
      getFriendStatus({ authenticatedUserId, userId }).then(setFriendStatus).catch(() => {});
    },
  }
});

export default UserProfileStore;
