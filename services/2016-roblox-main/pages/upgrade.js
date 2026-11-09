import React, { useEffect, useState } from "react";
import { createUseStyles } from "react-jss";
import AuthenticationStore from "../stores/authentication";
import { getMyMembership, updateMyMembership } from "../services/membership";

const plans = [
  { id: 1, name: "Builders Club", shortName: "BC", dailyRobux: 15, description: "A classic membership with a daily Robux stipend." },
  { id: 2, name: "Turbo Builders Club", shortName: "TBC", dailyRobux: 35, description: "A higher daily Robux stipend and a premium-looking membership." },
  { id: 3, name: "Outrageous Builders Club", shortName: "OBC", dailyRobux: 60, description: "The highest Builders Club tier and daily Robux stipend." },
];

const useStyles = createUseStyles({
  page: { maxWidth: "1040px", margin: "22px auto 50px", padding: "0 14px" },
  heading: { color: "#343434", fontSize: "32px", fontWeight: 600, margin: "0 0 8px" },
  intro: { color: "#555", fontSize: "16px", marginBottom: "22px" },
  current: { background: "#f4f8f4", border: "1px solid #d6e3d6", borderRadius: "4px", padding: "16px", marginBottom: "20px" },
  currentTitle: { fontSize: "13px", color: "#667366", textTransform: "uppercase", margin: "0 0 4px", fontWeight: 700 },
  currentName: { fontSize: "22px", color: "#236c37", fontWeight: 700, margin: 0 },
  grid: { display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: "16px", "@media(max-width:750px)": { gridTemplateColumns: "1fr" } },
  card: { background: "#fff", border: "1px solid #d5d5d5", borderRadius: "4px", padding: "20px", display: "flex", flexDirection: "column", minHeight: "250px", boxShadow: "0 1px 3px rgba(0,0,0,.06)" },
  planName: { fontSize: "21px", margin: "0 0 4px", color: "#333", fontWeight: 700 },
  subName: { color: "#777", fontSize: "13px", margin: "0 0 14px" },
  price: { display: "flex", alignItems: "baseline", gap: "6px", margin: "0 0 12px", color: "#25743b" },
  free: { fontSize: "28px", fontWeight: 700 },
  freeNote: { color: "#25743b", fontSize: "14px", fontWeight: 600 },
  desc: { color: "#666", fontSize: "14px", lineHeight: 1.45, flex: 1 },
  stipend: { fontWeight: 700, color: "#333", margin: "0 0 14px" },
  button: { width: "100%", border: 0, background: "#278447", color: "white", borderRadius: "3px", padding: "10px 12px", fontWeight: 700, cursor: "pointer", "&:hover": { background: "#1f6e39" }, "&:disabled": { opacity: .55, cursor: "default" } },
  selected: { background: "#6b7470", "&:hover": { background: "#6b7470" } },
  message: { margin: "14px 0 0", color: "#286b39", fontWeight: 600 },
  error: { margin: "14px 0 0", color: "#a32727", fontWeight: 600 },
  note: { marginTop: "22px", fontSize: "13px", color: "#777" },
});

const UpgradePage = () => {
  const s = useStyles();
  const auth = AuthenticationStore.useContainer();
  const [current, setCurrent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (auth.isPending) return;
    if (!auth.isAuthenticated) {
      setLoading(false);
      return;
    }
    let active = true;
    getMyMembership()
      .then(data => { if (active) setCurrent(data); })
      .catch(e => { if (active) setError(e.message || "Could not load your membership."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [auth.isPending, auth.isAuthenticated]);

  const choosePlan = async membershipType => {
    if (!auth.isAuthenticated) {
      window.location.href = "/login?returnUrl=" + encodeURIComponent("/upgrade");
      return;
    }
    setSubmitting(true);
    setMessage("");
    setError("");
    try {
      const updated = await updateMyMembership({ membershipType });
      setCurrent(updated);
      setMessage("Your free membership upgrade has been applied.");
    } catch (e) {
      setError(e.message || "Could not update your membership. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const currentId = current ? Number(current.membershipType) : 0;
  const currentPlan = plans.find(plan => plan.id === currentId);
  return (
    <main className={s.page}>
      <h1 className={s.heading}>Builders Club Upgrades</h1>
      <p className={s.intro}>Choose a membership tier for your Temporia account. All membership tiers are free.</p>

      {!auth.isAuthenticated && !auth.isPending ? (
        <section className={s.current}>
          Sign in to view or change your membership.
        </section>
      ) : null}

      {auth.isAuthenticated && current ? (
        <section className={s.current}>
          <p className={s.currentTitle}>Your current membership</p>
          <p className={s.currentName}>{current.displayName || "None"}</p>
          <p className="mb-0">{Number(current.dailyRobux || 0).toLocaleString()} Robux daily stipend</p>
        </section>
      ) : null}

      <div className={s.grid}>
        {plans.map(plan => {
          const isCurrent = currentId === plan.id;
          return (
            <section className={s.card} key={plan.id}>
              <h2 className={s.planName}>{plan.name}</h2>
              <p className={s.subName}>{plan.shortName}</p>
              <p className={s.price}><span className={s.free}>FREE</span><span className={s.freeNote}>No payment required</span></p>
              <p className={s.desc}>{plan.description}</p>
              <p className={s.stipend}>{plan.dailyRobux} Robux per day</p>
              <button
                className={s.button + (isCurrent ? " " + s.selected : "")}
                disabled={loading || submitting || isCurrent}
                onClick={() => choosePlan(plan.id)}
              >
                {isCurrent ? "Current Membership" : submitting ? "Updating..." : "Choose for Free"}
              </button>
            </section>
          );
        })}
      </div>

      {message ? <p className={s.message} role="status">{message}</p> : null}
      {error ? <p className={s.error} role="alert">{error}</p> : null}
      <p className={s.note}>Membership selection changes your in-game membership tier and daily stipend. No real-money payment is taken.</p>
    </main>
  );
};

export default UpgradePage;
