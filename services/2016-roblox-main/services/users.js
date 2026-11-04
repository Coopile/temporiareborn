import request from "../lib/request"
import { getFullUrl } from "../lib/request";

const baseUrl = getFullUrl('users', '');

export const getMyInfo = () => {
  return request('GET', baseUrl + '/v1/users/authenticated').then(d => d.data)
}

export const getUserInfo = ({ userId }) => {
  return request('GET', baseUrl + '/v1/users/' + userId).then(d => d.data)
}

export const getUserStatus = ({ userId }) => {
  return request('GET', baseUrl + '/v1/users/' + userId + '/status').then(d => d.data)
}

export const updateStatus = ({ newStatus, userId }) => {
  return request('PATCH', getFullUrl('users', '/v1/users/' + userId + '/status'), {
    status: newStatus,
  }).then(d => d.data)
}

export const getPreviousUsernames = async ({ userId }) => {
  // The backend currently returns the full username-history collection and
  // does not provide nextPageCursor. Do not loop on an undefined cursor.
  const response = await request('GET', getFullUrl('users', '/v1/users/' + userId + '/username-history?limit=100'));
  const entries = Array.isArray(response?.data?.data) ? response.data.data : [];
  return entries.map(entry => entry.name).filter(Boolean);
};

export const searchUsers = async ({keyword}) => {
  // This backend does not implement the legacy /search/users/results route.
  // Use the supported usernames endpoint so existing accounts can be found.
  const username = String(keyword || '').trim();
  if (!username) {
    return { UserSearchResults: [] };
  }

  const response = await request('POST', getFullUrl('users', '/v1/usernames/users'), {
    usernames: [username],
  });
  const users = Array.isArray(response?.data?.data) ? response.data.data : [];

  return {
    UserSearchResults: users.map(user => {
      const userId = user.id ?? user.Id ?? user.userId ?? user.UserId;
      const name = user.name ?? user.Name ?? user.username ?? user.Username ?? username;
      return {
        UserId: userId,
        Name: name,
        UserProfilePageUrl: '/users/' + userId + '/profile',
      };
    }).filter(user => user.UserId !== undefined && user.UserId !== null),
  };
}

export const getMembershipType = async ({userId}) => {
  return request('GET', getFullUrl('premiumfeatures', '/v1/users/'+userId+'/validate-membership')).then(d => d.data).then(data => {
    if (data === true) {
      return 4;
    }else if (data === false) {
      return 0;
    }
    return data;
  })
}

export const getUserIdByUsername = async (username) => {
  let result = await request('POST', getFullUrl('users', `/v1/usernames/users`), {
    usernames: [username],
  });
  if (!result.data.data.length)
    throw new Error('Invalid username');
  return result.data.data[0].id;
}
