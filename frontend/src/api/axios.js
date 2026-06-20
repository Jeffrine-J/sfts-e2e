/**
 * axios.js — Pre-configured Axios instance (v2.0)
 * Supports credentials (cookies) for refresh tokens.
 * Auto-retries on 401 by attempting a token refresh.
 */
import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api",
  timeout: 60_000,  // 60s for large file uploads
  headers: { "Content-Type": "application/json" },
  withCredentials: true, // Send cookies for refresh tokens
});

// Request interceptor: attach token if present
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("sfts_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Track if we're currently refreshing to prevent loops
let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
  failedQueue.forEach(({ resolve, reject }) => {
    if (error) reject(error);
    else resolve(token);
  });
  failedQueue = [];
};

// Response interceptor: auto-refresh on 401
api.interceptors.response.use(
  (res) => res,
  async (err) => {
    const originalReq = err.config;

    // If 401 and not already retrying and not the refresh endpoint itself
    if (err.response?.status === 401 && !originalReq._retry && !originalReq.url?.includes("/auth/refresh")) {
      if (isRefreshing) {
        // Queue this request until refresh completes
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        }).then((token) => {
          originalReq.headers.Authorization = `Bearer ${token}`;
          return api(originalReq);
        });
      }

      originalReq._retry = true;
      isRefreshing = true;

      try {
        const refreshRes = await api.post("/auth/refresh");
        const newToken = refreshRes.data.token;
        if (newToken) {
          localStorage.setItem("sfts_token", newToken);
          api.defaults.headers.common["Authorization"] = `Bearer ${newToken}`;
          processQueue(null, newToken);

          originalReq.headers.Authorization = `Bearer ${newToken}`;
          return api(originalReq);
        }
      } catch (refreshErr) {
        processQueue(refreshErr, null);
        localStorage.removeItem("sfts_token");
        delete api.defaults.headers.common["Authorization"];
        // Don't redirect here — let AuthContext handle it
      } finally {
        isRefreshing = false;
      }
    }

    // Normalize error message
    const message =
      err.response?.data?.error ||
      err.response?.data?.message ||
      err.message ||
      "An unexpected error occurred.";
    return Promise.reject(new Error(message));
  }
);

export default api;
