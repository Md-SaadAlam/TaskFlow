import axios from 'axios';

// The backend URL comes from the VITE_API_URL environment variable (see frontend/.env.example).
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5001/api';

export const TOKEN_KEY = 'teamsync_token';

const client = axios.create({
  baseURL: API_URL,
  timeout: 60000, // free hosting can take ~1 minute to wake up
});

let firstApiRequestSeen = false;
let firstApiRequestTimer;

// Attach the login token to every request.
client.interceptors.request.use((config) => {
  if (!firstApiRequestSeen) {
    firstApiRequestSeen = true;
    config.tracksInitialRequest = true;
    firstApiRequestTimer = window.setTimeout(() => {
      window.dispatchEvent(new Event('api:slow-start'));
    }, 4000);
  }
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// If the server says the token is invalid/expired, log the user out.
client.interceptors.response.use(
  (response) => response,
  (error) => {
    const url = error.config?.url || '';
    const isAuthForm = url.includes('/auth/login') || url.includes('/auth/register');
    if (error.response?.status === 401 && !isAuthForm) {
      localStorage.removeItem(TOKEN_KEY);
      window.dispatchEvent(new Event('auth:expired'));
    }
    return Promise.reject(error);
  }
);

function finishInitialRequest(config) {
  if (!config?.tracksInitialRequest) return;
  window.clearTimeout(firstApiRequestTimer);
  window.dispatchEvent(new Event('api:ready'));
}

client.interceptors.response.use(
  (response) => {
    finishInitialRequest(response.config);
    return response;
  },
  (error) => {
    finishInitialRequest(error.config);
    return Promise.reject(error);
  }
);

// Turns any Axios error into a message that is safe and helpful to show to the user.
export function getErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  if (error.response?.data?.message) return error.response.data.message;
  if (error.code === 'ECONNABORTED') return 'The server took too long to respond. Please try again.';
  if (error.request) return 'Cannot reach the server. Check your internet connection or try again in a moment.';
  return fallback;
}

export default client;
