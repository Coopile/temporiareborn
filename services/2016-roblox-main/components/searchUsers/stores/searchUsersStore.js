import {createContainer} from "unstated-next";
import {useEffect, useState} from "react";
import {searchUsers} from "../../../services/users";
import {multiGetPresence} from "../../../services/presence";
import getFlag from "../../../lib/getFlag";

const SearchUsersStore = createContainer(() => {
  const [keyword, setKeyword] = useState(null);
  const [data, setData] = useState(null);
  const [locked, setLocked] = useState(false);
  const [presence, setPresence] = useState({});
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    const query = String(keyword || "").trim();

    setPresence({});
    setError(null);

    if (!query && !getFlag("searchUsersAllowNullKeyword", false)) {
      setData({ UserSearchResults: [] });
      setLocked(false);
      return () => { active = false; };
    }

    setLocked(true);
    searchUsers({ keyword: query, limit: 12, offset: 0 })
      .then(async result => {
        if (!active) return;
        const users = Array.isArray(result?.UserSearchResults)
          ? result.UserSearchResults
          : [];
        setData({ UserSearchResults: users });

        if (!users.length) {
          setPresence({});
          return;
        }

        try {
          const presenceData = await multiGetPresence({
            userIds: users.map(user => user.UserId).filter(id => id !== null && id !== undefined),
          });
          if (!active) return;
          const nextPresence = {};
          for (const entry of (Array.isArray(presenceData) ? presenceData : [])) {
            nextPresence[entry.userId] = entry;
          }
          setPresence(nextPresence);
        } catch (presenceError) {
          // Presence is supplementary: a presence outage must not hide search results.
          if (active) setPresence({});
        }
      })
      .catch(searchError => {
        if (!active) return;
        setData({ UserSearchResults: [] });
        setPresence({});
        setError(searchError);
      })
      .finally(() => {
        if (active) setLocked(false);
      });

    return () => { active = false; };
  }, [keyword]);

  return {
    keyword,
    setKeyword,
    data,
    setData,
    presence,
    locked,
    setLocked,
    error,
  };
});

export default SearchUsersStore;
