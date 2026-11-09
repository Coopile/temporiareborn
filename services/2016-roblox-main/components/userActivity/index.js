import dayjs from "dayjs";
import { createUseStyles } from "react-jss";
import { getGameUrl } from "../../services/games";
import Link from "../link";

const useStyles = createUseStyles({
  offline: {
    display: "inline-block",
    width: "28px",
    height: "28px",
    borderRadius: "50%",
    background: "#8b8b8b",
    border: "2px solid #fff",
    boxSizing: "border-box",
    verticalAlign: "middle",
    position: "relative",
    "&::after": {
      content: '"',
      position: "absolute",
      width: "8px",
      height: "8px",
      left: "8px",
      top: "8px",
      borderRadius: "50%",
      background: "#fff",
    },
  },
});

const Activity = props => {
  const s = useStyles();
  const activity = props.lastLocation;
  const lastOnline = props.lastOnline;
  const online = !!lastOnline && dayjs(lastOnline).isValid() &&
    dayjs(lastOnline).isAfter(dayjs().subtract(5, "minutes"));

  if (!online) {
    return (
      <span
        className={s.offline + " avatar-status friend-status"}
        title="Offline"
        aria-label="Offline"
      />
    );
  }

  if (activity === "Playing") {
    return (
      <div>
        <Link href={getGameUrl({ placeId: props.placeId, name: "-" })}>
          <a>
            <span className="avatar-status friend-status icon-game" title="Playing" />
          </a>
        </Link>
      </div>
    );
  }

  if (activity === "Studio") {
    return <span className="avatar-status friend-status icon-studio" title="Developing" />;
  }

  return <span className="avatar-status friend-status icon-online" title="Online" />;
};

export default Activity;
