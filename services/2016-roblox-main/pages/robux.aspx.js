import React, { useEffect } from "react";
import { createUseStyles } from "react-jss";
import AuthenticationStore from "../stores/authentication";
import MoneyPageStore from "../components/myMoney/stores/moneyPageStore";
import MyMoney from "../components/myMoney";

const useStyles = createUseStyles({
  page: { maxWidth: "1120px", margin: "18px auto 40px", padding: "0 12px" },
  header: { background: "#fff", border: "1px solid #ddd", padding: "18px 20px", marginBottom: "14px" },
  title: { color: "#333", fontSize: "30px", fontWeight: 600, margin: "0 0 8px" },
  balanceRow: { display: "flex", flexWrap: "wrap", gap: "14px" },
  balance: { minWidth: "180px", background: "#f8f8f8", border: "1px solid #e2e2e2", borderRadius: "3px", padding: "11px 14px" },
  label: { color: "#777", textTransform: "uppercase", fontSize: "12px", fontWeight: 700, margin: "0 0 3px" },
  value: { fontSize: "24px", fontWeight: 700, color: "#25723b", margin: 0 },
  note: { color: "#666", fontSize: "14px", margin: "13px 0 0" },
});

const RobuxPage = () => {
  const s = useStyles();
  const auth = AuthenticationStore.useContainer();

  useEffect(() => {
    if (auth.userId && typeof auth.refreshBalances === "function") {
      auth.refreshBalances().catch(error => {
        console.error("[economy] Could not refresh the Robux page balance", error);
      });
    }
  }, [auth.userId, auth.refreshBalances]);

  return (
    <main className={s.page}>
      <section className={s.header}>
        <h1 className={s.title}>Robux & Transactions</h1>
        <div className={s.balanceRow}>
          <div className={s.balance}>
            <p className={s.label}>Robux Balance</p>
            <p className={s.value}>{auth.isPending || auth.robux === null ? "—" : auth.robux.toLocaleString()}</p>
          </div>
          <div className={s.balance}>
            <p className={s.label}>Tickets Balance</p>
            <p className={s.value}>{auth.isPending || auth.tix === null ? "—" : auth.tix.toLocaleString()}</p>
          </div>
        </div>
        <p className={s.note}>Review your recent purchases, sales, and currency transactions below.</p>
      </section>
      <MoneyPageStore.Provider>
        <MyMoney type="My Transactions" />
      </MoneyPageStore.Provider>
    </main>
  );
};

export default RobuxPage;
