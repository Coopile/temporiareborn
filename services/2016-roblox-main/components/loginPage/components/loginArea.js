import { useRef, useState } from "react";
import { createUseStyles } from "react-jss";
import { login } from "../../../services/auth";
import useButtonStyles from "../../../styles/buttonStyles";
import ActionButton from "../../actionButton";

const useStyles = createUseStyles({
    header: {
        fontSize: "35px",
        color: "#343434",
        marginBottom: "8px",
    },
    input: {
        width: "calc(100% - 90px)",
        display: "inline-block",
    },
    inputLabel: {
        width: "90px",
        display: "inline-block",
        color: "#343434",
    },
    signInButtonWrapper: {
        float: "right",
    },
    loginWrapper: {
        maxWidth: "360px",
    },
    helpLink: {
        display: "inline-block",
        marginTop: "12px",
        fontSize: "13px",
    },
});

const LoginArea = () => {
    const buttonStyles = useButtonStyles();
    const s = useStyles();
    const usernameRef = useRef(null);
    const passwordRef = useRef(null);
    const [locked, setLocked] = useState(false);
    const [feedback, setFeedback] = useState("");

    const onLoginClick = async (event) => {
        if (event && event.preventDefault) event.preventDefault();
        if (locked) return;
        setFeedback("");

        const username = (usernameRef.current?.value || "").trim();
        const password = passwordRef.current?.value || "";
        if (!username) {
            setFeedback("Enter your username.");
            usernameRef.current?.focus();
            return;
        }
        if (!password) {
            setFeedback("Enter your password.");
            passwordRef.current?.focus();
            return;
        }

        setLocked(true);
        try {
            // The backend issues a secure, HttpOnly account session cookie.
            await login({ username, password });
            window.location.assign("/home");
        } catch (error) {
            const apiMessage = error?.response?.data?.errors?.[0]?.message;
            const normalizedApiMessage = typeof apiMessage === "string"
                ? apiMessage.trim().toLowerCase()
                : "";
            const accountNotFound =
                normalizedApiMessage.includes("no account exists with that username") ||
                normalizedApiMessage.includes("account not found");

            const message = accountNotFound
                ? "Account not found! Try again."
                : apiMessage ||
                    (error?.response?.status === 503
                        ? "Login is temporarily unavailable. Please try again later."
                        : error?.message) ||
                    "Unable to sign in. Check your connection and try again.";
            setFeedback(message);
        } finally {
            setLocked(false);
        }
    };

    const onEnter = (event) => {
        if (event.key === "Enter") onLoginClick(event);
    };

    return <div className="row">
        <div className="col-12">
            <h1 className={s.header}>Log in to Temporia</h1>
            <p className="text-muted mb-3">Use your Temporia username and password.</p>
            {feedback && <div className="alert alert-danger py-2 mb-3" role="alert">{feedback}</div>}
        </div>
        <div className="col-12">
            <div className={"ms-4 me-4 " + s.loginWrapper}>
                <div>
                    <div className={s.inputLabel}>
                        <label className="fw-bold me-4" htmlFor="temporia-login-username">Username:</label>
                    </div>
                    <div className={s.input}>
                        <input
                            id="temporia-login-username"
                            name="username"
                            disabled={locked}
                            type="text"
                            className="w-100 form-control"
                            placeholder="Username"
                            autoComplete="username"
                            ref={usernameRef}
                            onKeyDown={onEnter}
                        />
                    </div>
                </div>
                <div className="mt-2">
                    <div className={s.inputLabel}>
                        <label className="fw-bold me-4" htmlFor="temporia-login-password">Password:</label>
                    </div>
                    <div className={s.input}>
                        <input
                            id="temporia-login-password"
                            name="password"
                            disabled={locked}
                            type="password"
                            className="w-100 form-control"
                            placeholder="Password"
                            autoComplete="current-password"
                            ref={passwordRef}
                            onKeyDown={onEnter}
                        />
                    </div>
                </div>
                <div className="mt-3 clearfix">
                    <div className={s.signInButtonWrapper}>
                        <ActionButton
                            disabled={locked}
                            label={locked ? "Signing in..." : "Sign In"}
                            className={buttonStyles.continueButton}
                            onClick={onLoginClick}
                        />
                    </div>
                </div>
                <a className={s.helpLink} href="/auth/password-reset">Forgot your password?</a>
            </div>
        </div>
    </div>;
};

export default LoginArea;
