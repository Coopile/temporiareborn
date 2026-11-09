import React, { useEffect, useMemo, useState } from "react";
import { createUseStyles } from "react-jss";
import getFlag from "../../lib/getFlag";
import request, { getBaseUrl } from "../../lib/request";
import { getFriends } from "../../services/friends";
import { multiGetPresence } from "../../services/presence";
import { getGameList, multiGetPlaceDetails } from "../../services/games";
import { multiGetUniverseIcons } from "../../services/thumbnails";
import AuthenticationStore from "../../stores/authentication";
import PlayerHeadshot from "../playerHeadshot";
import PlayerImage from "../playerImage";
import Activity from "../userActivity";
import SmallGameCard from "../smallGameCard";
import Link from "../link";
import MyFeed from "./components/myFeed";

const useStyles = createUseStyles({
  container: {
    maxWidth: "1240px!important",
    paddingTop: "12px",
    paddingBottom: "42px",
    "@media(max-width: 600px)": { paddingLeft: "12px", paddingRight: "12px" },
  },
  profileHeader: {
    display: "flex",
    alignItems: "center",
    gap: "24px",
    minHeight: "190px",
    marginBottom: "22px",
    "@media(max-width: 575px)": {
      flexDirection: "column",
      alignItems: "flex-start",
      gap: "14px",
      minHeight: "0",
    },
  },
  avatar: {
    width: "174px",
    height: "174px",
    flex: "0 0 174px",
    borderRadius: "50%",
    overflow: "hidden",
    border: "1px solid #dedede",
    background: "#fff",
    boxShadow: "0 1px 5px rgba(0,0,0,.18)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    "& img": { width: "100%", height: "100%", objectFit: "cover" },
    "@media(max-width: 575px)": { width: "132px", height: "132px", flexBasis: "132px" },
  },
  greeting: {
    fontSize: "40px",
    lineHeight: 1.15,
    fontWeight: 400,
    color: "#0055b3",
    margin: 0,
    overflowWrap: "anywhere",
    "@media(max-width: 575px)": { fontSize: "32px" },
  },
  greetingNote: { color: "#6b6b6b", fontSize: "15px", margin: "7px 0 0" },
  section: { marginBottom: "27px", minWidth: 0 },
  sectionHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "12px",
    marginBottom: "12px",
  },
  sectionTitle: {
    fontSize: "30px",
    lineHeight: 1.2,
    fontWeight: 400,
    color: "#171717",
    margin: 0,
    "@media(max-width: 575px)": { fontSize: "25px" },
  },
  seeAll: {
    background: "#079ff0",
    color: "#fff!important",
    borderRadius: "4px",
    padding: "7px 24px",
    minWidth: "104px",
    textAlign: "center",
    fontSize: "16px",
    fontWeight: 600,
    textDecoration: "none!important",
    "&:hover": { background: "#078bd2", color: "#fff" },
    "@media(max-width: 420px)": { padding: "7px 12px", minWidth: "80px" },
  },
  panel: {
    background: "#fff",
    border: "1px solid #e0e0e0",
    boxShadow: "0 2px 6px rgba(0,0,0,.12)",
    padding: "16px 18px",
    minHeight: "78px",
    color: "#555",
  },
  emptyText: { fontSize: "17px", fontWeight: 300, margin: 0, lineHeight: 1.5 },
  loadingText: { fontSize: "16px", color: "#777", margin: 0 },
  friends: {
    display: "flex",
    flexWrap: "nowrap",
    alignItems: "flex-start",
    overflowX: "auto",
    gap: "16px",
    padding: "3px 0 8px",
  },
  friend: {
    flex: "0 0 88px",
    width: "88px",
    textAlign: "center",
    color: "#0055b3!important",
    textDecoration: "none!important",
    "&:hover": { textDecoration: "underline!important" },
  },
  friendAvatarWrap: {
    width: "76px",
    height: "76px",
    position: "relative",
    margin: "0 auto 6px",
  },
  friendAvatar: {
    width: "76px",
    height: "76px",
    borderRadius: "50%",
    overflow: "hidden",
    border: "1px solid #ddd",
    background: "#f4f4f4",
    boxShadow: "0 1px 3px rgba(0,0,0,.12)",
    "& img": { width: "100%", height: "100%", objectFit: "cover", display: "block" },
  },
  friendActivity: {
    position: "absolute",
    right: "-5px",
    bottom: "-5px",
    zIndex: 2,
    width: "28px",
    height: "28px",
    borderRadius: "50%",
    border: "1px solid #fff",
    background: "#fff",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    "& .avatar-status": { width: "22px", height: "22px" },
  },
  friendName: {
    margin: 0,
    fontSize: "14px",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  gameGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))",
    gap: "12px",
    "& > div": { minWidth: 0 },
    "@media(max-width: 480px)": { gridTemplateColumns: "repeat(2, minmax(0, 1fr))" },
  },
  gameCard: { minWidth: 0 },
  lowerGrid: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1.08fr) minmax(0, .92fr)",
    gap: "22px",
    alignItems: "start",
    "@media(max-width: 850px)": { gridTemplateColumns: "1fr", gap: "4px" },
  },
  feedFrame: { minWidth: 0, "& iframe": { display: "block", border: 0, maxWidth: "100%" } },
  newsItem: {
    display: "block",
    padding: "11px 2px",
    borderBottom: "1px solid #e5e5e5",
    color: "#079ff0!important",
    fontSize: "16px",
    textDecoration: "none!important",
    "&:last-child": { borderBottom: 0 },
    "&:hover": { textDecoration: "underline!important" },
  },
  newsMeta: { display: "block", color: "#999", fontSize: "12px", marginTop: "3px" },
});

const iconMapForGames = async games => {
  const universeIds = [...new Set((games || []).map(game => game.universeId).filter(Boolean))];
  if (!universeIds.length) return {};
  try {
    const result = await multiGetUniverseIcons({ universeIds, size: "150x150" });
    return (result || []).reduce((map, entry) => {
      if (entry && entry.targetId && entry.imageUrl) map[entry.targetId] = entry.imageUrl;
      return map;
    }, {});
  } catch (error) {
    return {};
  }
};

const MyDashboard = () => {
  const s = useStyles();
  const auth = AuthenticationStore.useContainer();
  const [friends, setFriends] = useState(null);
  const [friendPresence, setFriendPresence] = useState({});
  const [recentGames, setRecentGames] = useState(null);
  const [favoriteGames, setFavoriteGames] = useState(null);
  const [icons, setIcons] = useState({});
  const [recentError, setRecentError] = useState(false);
  const [favoriteError, setFavoriteError] = useState(false);

  useEffect(() => {
    let active = true;
    if (!auth.userId) return () => { active = false; };

    getFriends({ userId: auth.userId })
      .then(result => { if (active) setFriends(Array.isArray(result) ? result : []); })
      .catch(() => { if (active) setFriends([]); });

    getGameList({ sortToken: "recent", limit: 8, keyword: "" })
      .then(async response => {
        const games = Array.isArray(response && response.games) ? response.games : [];
        const gameIcons = await iconMapForGames(games);
        if (active) {
          setRecentGames(games);
          setIcons(current => ({ ...current, ...gameIcons }));
          setRecentError(false);
        }
      })
      .catch(() => {
        if (active) {
          setRecentGames([]);
          setRecentError(true);
        }
      });

    const loadFavorites = async () => {
      try {
        const response = await request(
          "GET",
          getBaseUrl() + "/users/favorites/list-json?userId=" +
            encodeURIComponent(auth.userId) + "&assetTypeId=9&itemsPerPage=8&pageNumber=1"
        );
        const data = response && response.data ? response.data : {};
        const entries = data.Data && Array.isArray(data.Data.Items)
          ? data.Data.Items
          : data.data && Array.isArray(data.data.Items) ? data.data.Items : [];
        const placeIds = entries
          .map(entry => entry && (entry.Item || entry.item))
          .filter(item => item && item.AssetId)
          .map(item => Number(item.AssetId))
          .filter(id => Number.isFinite(id) && id > 0);

        if (!placeIds.length) {
          if (active) setFavoriteGames([]);
          return;
        }

        const placeDetails = await multiGetPlaceDetails({ placeIds });
        const games = (placeDetails || []).map(place => ({
          placeId: place.placeId,
          creatorId: place.builderId,
          creatorType: place.builderType,
          creatorName: place.builder,
          universeId: place.universeId,
          name: place.name,
          playerCount: place.playerCount || 0,
          totalUpVotes: 0,
          totalDownVotes: 0,
        }));
        const gameIcons = await iconMapForGames(games);
        if (active) {
          setFavoriteGames(games);
          setIcons(current => ({ ...current, ...gameIcons }));
          setFavoriteError(false);
        }
      } catch (error) {
        if (active) {
          setFavoriteGames([]);
          setFavoriteError(true);
        }
      }
    };

    loadFavorites();
    return () => { active = false; };
  }, [auth.userId]);

  useEffect(() => {
    if (!Array.isArray(friends)) return undefined;
    if (friends.length === 0) {
      setFriendPresence({});
      return undefined;
    }

    let active = true;
    let inFlight = false;
    const refreshPresence = async () => {
      if (!active || inFlight || document.visibilityState === "hidden") return;
      inFlight = true;
      try {
        const result = await multiGetPresence({ userIds: friends.map(friend => friend.id) });
        if (!active) return;
        const next = {};
        for (const entry of Array.isArray(result) ? result : []) {
          next[entry.userId] = entry;
        }
        // Missing/failed entries are shown as offline rather than leaving a
        // stale green icon on screen.
        setFriendPresence(next);
      } catch (error) {
        if (active) setFriendPresence({});
        console.error("[presence] Could not refresh friend status", error);
      } finally {
        inFlight = false;
      }
    };

    refreshPresence();
    const interval = window.setInterval(refreshPresence, 30 * 1000);
    const onFocus = () => refreshPresence();
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") refreshPresence();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [friends]);

  const feedEnabled = getFlag("userFeedEnabled", false);
  const friendCount = useMemo(() => friends ? friends.length : 0, [friends]);

  const renderGames = games => (
    <div className={s.gameGrid}>
      {games.map(game => (
        <div className={s.gameCard} key={game.placeId}>
          <SmallGameCard
            name={game.name}
            placeId={game.placeId}
            creatorId={game.creatorId}
            creatorType={game.creatorType}
            creatorName={game.creatorName}
            iconUrl={icons[game.universeId]}
            playerCount={game.playerCount || 0}
            likes={game.totalUpVotes || 0}
            dislikes={game.totalDownVotes || 0}
            hideVoting
          />
        </div>
      ))}
    </div>
  );

  if (!auth.userId) return null;

  return (
    <div className={"container " + s.container}>
      <header className={s.profileHeader}>
        <div className={s.avatar}>
          <PlayerHeadshot id={auth.userId} name={auth.username} size={420} />
        </div>
        <div>
          <h1 className={s.greeting}>Hello, {auth.username}!</h1>
          <p className={s.greetingNote}>Welcome back to Temporia. What would you like to explore today?</p>
        </div>
      </header>

      <section className={s.section}>
        <div className={s.sectionHeader}>
          <h2 className={s.sectionTitle}>Friends ({friendCount})</h2>
          <Link href={"/users/" + auth.userId + "/friends"}><a className={s.seeAll}>See All</a></Link>
        </div>
        <div className={s.panel}>
          {friends === null ? <p className={s.loadingText}>Loading friends...</p> : null}
          {friends && friends.length > 0 ? (
            <div className={s.friends}>
              {friends.slice(0, 24).map(friend => (
                <Link key={friend.id} href={"/users/" + friend.id + "/profile"}>
                  <a className={s.friend} title={friend.name}>
                    <div className={s.friendAvatarWrap}>
                      <div className={s.friendAvatar}>
                        <PlayerImage id={friend.id} name={friend.name} />
                      </div>
                      <span className={s.friendActivity}>
                        <Activity {...(friendPresence[friend.id] || {})} />
                      </span>
                    </div>
                    <p className={s.friendName}>{friend.name}</p>
                  </a>
                </Link>
              ))}
            </div>
          ) : null}
          {friends && friends.length === 0 ? <p className={s.emptyText}>Looks like you have no friends. How sad.</p> : null}
        </div>
      </section>

      <section className={s.section}>
        <div className={s.sectionHeader}>
          <h2 className={s.sectionTitle}>Recently Played</h2>
          <Link href="/games"><a className={s.seeAll}>See All</a></Link>
        </div>
        <div className={s.panel}>
          {recentGames === null ? <p className={s.loadingText}>Loading recently played games...</p> : null}
          {recentGames && recentGames.length > 0 ? renderGames(recentGames) : null}
          {recentGames && recentGames.length === 0 ? (
            <p className={s.emptyText}>{recentError ? "Your recent games could not be loaded right now." : "You haven't played any games yet."}</p>
          ) : null}
        </div>
      </section>

      <section className={s.section}>
        <div className={s.sectionHeader}>
          <h2 className={s.sectionTitle}>My Favorites</h2>
          <Link href={"/users/" + auth.userId + "/favorites"}><a className={s.seeAll}>See All</a></Link>
        </div>
        <div className={s.panel}>
          {favoriteGames === null ? <p className={s.loadingText}>Loading favorite games...</p> : null}
          {favoriteGames && favoriteGames.length > 0 ? renderGames(favoriteGames) : null}
          {favoriteGames && favoriteGames.length === 0 ? (
            <p className={s.emptyText}>{favoriteError ? "Your favorite games could not be loaded right now." : "No Favorite Games."}</p>
          ) : null}
        </div>
      </section>

      <div className={s.lowerGrid}>
        <section className={s.section}>
          <div className={s.sectionHeader}>
            <h2 className={s.sectionTitle}>My Feed</h2>
          </div>
          <div className={s.panel + " " + s.feedFrame}>
            {feedEnabled ? <MyFeed /> : <p className={s.emptyText}>Your friends' updates will appear here.</p>}
          </div>
        </section>

        <section className={s.section}>
          <div className={s.sectionHeader}>
            <h2 className={s.sectionTitle}>Blog News</h2>
            <Link href="/Forum/Default.aspx"><a className={s.seeAll}>See All</a></Link>
          </div>
          <div className={s.panel}>
            <Link href="/Forum/Default.aspx">
              <a className={s.newsItem}>
                Temporia Community
                <span className={s.newsMeta}>Visit the forums for community discussions and updates.</span>
              </a>
            </Link>
            <Link href="/games">
              <a className={s.newsItem}>
                Discover Games
                <span className={s.newsMeta}>Explore places created by the Temporia community.</span>
              </a>
            </Link>
            <Link href="/catalog">
              <a className={s.newsItem}>
                Catalog
                <span className={s.newsMeta}>Browse items and customize your avatar.</span>
              </a>
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
};

export default MyDashboard;
