const API_BASE_URL = '/api';

// Auth endpoints that should NOT trigger a global logout/redirect on 401.
const AUTH_ENDPOINTS = ['/auth/login', '/auth/register'];

const getHeaders = (options: RequestInit = {}): Headers => {
  const headers = new Headers(options.headers);
  const token = localStorage.getItem('token');

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  // Let the browser set Content-Type and boundary for FormData.
  const isFormData =
    typeof FormData !== 'undefined' && options.body instanceof FormData;

  if (!isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  return headers;
};

const handleUnauthorized = (endpoint: string) => {
  const isAuthEndpoint = AUTH_ENDPOINTS.some(
    (path) => endpoint === path
  );

  if (!isAuthEndpoint) {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.href = '/login';
    throw new Error('Unauthorized');
  }
};

export const fetchApi = async (
  endpoint: string,
  options: RequestInit = {}
) => {
  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers: getHeaders(options),
  });

  if (response.status === 401) {
    handleUnauthorized(endpoint);
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data.error || `Error: ${response.status} ${response.statusText}`
    );
  }

  return data;
};

// Use this for authenticated file downloads.
export const fetchApiBlob = async (
  endpoint: string
): Promise<Blob> => {
  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    method: 'GET',
    headers: getHeaders(),
  });

  if (response.status === 401) {
    handleUnauthorized(endpoint);
  }

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(
      data.error || `Error: ${response.status} ${response.statusText}`
    );
  }

  return response.blob();
};