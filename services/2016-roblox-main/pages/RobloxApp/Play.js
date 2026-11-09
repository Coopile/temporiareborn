import React, { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { createUseStyles } from "react-jss";
import { getBaseUrl } from "../../lib/request";
import request from "../../lib/request";
import AuthenticationStore from "../../stores/authentication";

const useStyles = createUseStyles({
  page: {
    minHeight: "calc(100vh - 120px)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "28px 14px",
  },
  panel: {
    width: "100%",
    maxWidth: "560px",
    padding: "28px",
    background: "#fff",
    border: "1px solid #d7ded8",
    boxShadow: "0 2px 8px rgba(0,0,0,.12)",
    textAlign: "center",
  },
  title: { color: "#2e7d32", fontSize: "27px", fontWeight: 600, margin: "0 0 12px" },
  message: { color: "#555", fontSize: "16px", lineHeight: 1.5, margin: 0 },
  error: { color: "#a52727", fontSize: "15px", lineHeight: 1.5, margin: "12px 0 0" },
  back: {
    display: "inline-block",
    marginTop: "20px",
    padding: "9px 18px",
    color: "#fff!important",
    background: "#278447",
    borderRadius: "3px",
    textDecoration: "none!important",
    fontWeight: 600,
  },
});

const delay = milliseconds => new Promise(resolve => window.setTimeout(resolve, milliseconds));

const getApiError = error => {
  const data = error && error.response && error.response.data;
  if (data && Array.isArray(data.errors) && data.errors[0] && data.errors[0].message) {
    return data.errors[0].message;
  }
  if (data && typeof data.message === "string") return data.message;
  return error && error.message ? error.message : "The game could not be started.";
};

const WebPlayerLaunchPage = () => {
  const s = useStyles();
  const router = useRouter();
  const auth = AuthenticationStore.useContainer();
  const [message, setMessage] = useState("Preparing your game...");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!router.isReady || auth.isPending) return undefined;

    let cancelled = false;
    const placeIdValue = Array.isArray(router.query.placeId)
      ? router.query.placeId[0]
      : router.query.placeId;
    const placeId = Number(placeIdValue);

    const launch = async () => {
      if (!auth.isAuthenticated) {
        const returnUrl = "/RobloxApp/Play?placeId=" + encodeURIComponent(String(placeIdValue || ""));
        window.location.replace("/login?returnUrl=" + encodeURIComponent(returnUrl));
        return;
      }

      if (!Number.isSafeInteger(placeId) || placeId <= 0) {
        setError("The game link does not contain a valid place ID.");
        return;
      }

      try {
        let launchData = null;
        for (let attempt = 0; attempt < 8; attempt++) {
          if (cancelled) return;
          setMessage(attempt === 0 ? "Connecting to Temporia game servers..." : "The game server is starting. Retrying...");
          const response = await request(
            "GET",
            getBaseUrl() + "/game/PlaceLauncher.ashx?placeId=" + encodeURIComponent(placeId)
          );
          launchData = response && response.data ? response.data : null;

          if (launchData && Number(launchData.status) === 2 && launchData.joinScriptUrl) break;
          const status = Number(launchData && launchData.status);
          if (status === 3) throw new Error("Game joining is currently disabled for this experience.");
          if (status === 4 || status === 5 || status === 6 || status === 10 || status === 11 || status === 12) {
            throw new Error(launchData.message || "This game cannot be joined right now.");
          }
          if (attempt < 7) await delay(2000);
        }

        if (cancelled) return;
        if (!launchData || Number(launchData.status) !== 2 || !launchData.joinScriptUrl) {
          throw new Error("Temporia could not find a ready game server. Please try again later.");
        }

        const backendOrigin = new URL(getBaseUrl()).origin;
        const joinUrl = new URL(launchData.joinScriptUrl);
        if (joinUrl.origin !== backendOrigin || !/\/game\/join\.ashx$/i.test(joinUrl.pathname)) {
          throw new Error("The game server returned an invalid join address.");
        }

        setMessage("Getting your secure game connection...");
        const joinResponse = await request("GET", joinUrl.toString());
        const joinScript = typeof joinResponse.data === "string"
          ? joinResponse.data
          : JSON.stringify(joinResponse.data);

        if (!joinScript || joinScript === "null" || joinScript === "{}") {
          throw new Error("The game server returned an empty join response.");
        }

        if (cancelled) return;
        window.sessionStorage.setItem("temporia.webplayer.joinScript", joinScript);
        window.sessionStorage.setItem("temporia.webplayer.placeId", String(placeId));
        setMessage("Opening the Temporia WebPlayer...");
        window.location.replace("/webplayer/index.html");
      } catch (launchError) {
        if (!cancelled) {
          setError(getApiError(launchError));
          setMessage("Unable to start this game.");
        }
      }
    };

    launch();
    return () => {
      cancelled = true;
    };
  }, [router.isReady, router.query.placeId, auth.isPending, auth.isAuthenticated]);

  return (
    <main className={s.page}>
      <section className={s.panel} aria-live="polite">
        <h1 className={s.title}>Temporia WebPlayer</h1>
        <p className={s.message}>{message}</p>
        {error ? <p className={s.error}>{error}</p> : null}
        {error ? <a className={s.back} href="/games">Back to Games</a> : null}
      </section>
    </main>
  );
};

export default WebPlayerLaunchPage;
