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

export const searchUsers = async ({ keyword, limit = 12, offset = 0 }) => {
  const query = String(keyword || '').trim();
  const url = getFullUrl(
    'users',
    '/v1/users/search?keyword=' + encodeURIComponent(query) +
      '&limit=' + encodeURIComponent(limit) +
      '&offset=' + encodeURIComponent(offset)
  );
  const response = await request('GET', url);
  const results = response?.data?.UserSearchResults;
  return {
    UserSearchResults: Array.isArray(results) ? results : [],
  };
};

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
