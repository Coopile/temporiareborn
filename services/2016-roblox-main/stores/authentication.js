import { useCallback, useEffect, useState } from "react";
import { createContainer } from "unstated-next";
import request from "../lib/request";
import { getRobux } from "../services/economy";
import { getFriendRequestCount } from "../services/friends";
import { getUnreadMessageCount } from "../services/privateMessages";
import { getInboundTradeCount } from "../services/trades";
import { getMyInfo } from "../services/users";

const AuthenticationStore = createContainer(() => {
  const [userId, setUserId] = useState(null);
  const [username, setUsername] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isPending, setIsPending] = useState(true);
  const [robux, setRobux] = useState(null);
  const [tix, setTix] = useState(null);
  const [isStaff, setIsStaff] = useState(null);
  const [notificationCount, setNotificationCount] = useState({
    messages: 0,
    trades: 0,
    friendRequests: 0,
  })

  useEffect(() => {
    getMyInfo().then(result => {
      if (typeof result === 'string') {
        throw new Error('Unexpected Response');
      }
      console.log(result)
      setUserId(result.id);
      setIsStaff(result.isStaff);
      setUsername(result.name);
      setIsAuthenticated(true);
      setIsPending(false);
    }).catch(e => {
      setIsPending(false);
    });
  }, []);

  const refreshBalances = useCallback(async () => {
    if (!userId) return null;
    const data = await getRobux({ userId });
    setRobux(Number.isFinite(Number(data.robux)) ? Number(data.robux) : 0);
    setTix(Number.isFinite(Number(data.tickets)) ? Number(data.tickets) : 0);
    return data;
  }, [userId]);

  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    let heartbeatRunning = false;

    const heartbeat = () => {
      if (!active || heartbeatRunning ||
          (typeof document !== "undefined" && document.visibilityState === "hidden")) {
        return;
      }
      heartbeatRunning = true;
      // Authenticated requests refresh the server-side online_at timestamp.
      getMyInfo().then(result => {
        if (active && result && result.id === userId) {
          setUsername(result.name || username);
        }
      }).catch(() => {}).finally(() => {
        heartbeatRunning = false;
      });
    };

    const refresh = () => {
      refreshBalances().catch(e => {
        console.error('[error] robux refresh error', e);
      });
      heartbeat();
    };

    refresh();
    const interval = window.setInterval(refresh, 60 * 1000);
    const onFocus = () => refresh();
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibilityChange);

    Promise.all([
      getInboundTradeCount(),
      getUnreadMessageCount(),
      getFriendRequestCount(),
    ]).then(([inboundTradeCount, messageCount, friendRequestCount]) => {
      if (!active) return;
      setNotificationCount({
        messages: messageCount,
        friendRequests: friendRequestCount,
        trades: inboundTradeCount,
      });
    }).catch(e => {
      console.error("[error] notification refresh error", e);
    });

    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [userId, refreshBalances]);

  return {
    userId,
    username,
    isAuthenticated,
    isPending,

    robux,
    tix,
    refreshBalances,

    notificationCount,
    isStaff
  }
});

export default AuthenticationStore;