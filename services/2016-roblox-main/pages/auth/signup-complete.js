import React, { useEffect, useState } from "react";
import { redeemSignupHandoff } from "../../services/auth";

export default function SignupComplete() {
    const [message, setMessage] = useState("Finishing your signup and signing you in...");

    useEffect(() => {
        let active = true;
        const ticket = new URLSearchParams(
            window.location.hash.startsWith("#") ? window.location.hash.slice(1) : window.location.hash
        ).get("ticket");

        // The ticket is only needed once. Remove it from the visible URL before redemption.
        window.history.replaceState(null, document.title, window.location.pathname + window.location.search);

        if (!ticket) {
            setMessage("Your signup sign-in link is missing or expired. Please sign in.");
            return () => { active = false; };
        }

        redeemSignupHandoff(ticket)
            .then(() => {
                if (active) {
                    // The frontend root detects the new HttpOnly session and routes
                    // authenticated users to the dashboard.
                    window.location.replace("/");
                }
            })
            .catch((error) => {
                if (!active) return;
                const apiMessage = error?.response?.data?.errors?.[0]?.message;
                setMessage(apiMessage || "Your account was created, but automatic sign-in could not be completed. Please log in.");
            });

        return () => { active = false; };
    }, []);

    return (
        <main className="container py-5 text-center" style={{ minHeight: "60vh" }}>
            <h1 className="mb-3">Welcome to Temporia</h1>
            <p role="status" aria-live="polite">{message}</p>
            <a href="/login">Go to Log In</a>
        </main>
    );
}
