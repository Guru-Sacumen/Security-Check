import { normalizeApiOrigin, withAuth, authenticatedFetch } from "../../../../../common/utils/apiUtils.js";

function tryParseJson(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function httpJson(path, { token, method = "GET", body } = {}) {
  const apiUrl = normalizeApiOrigin();
  const response = await authenticatedFetch(`${apiUrl}${path}`, withAuth(token, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }));

  const text = await response.text();
  const parsed = tryParseJson(text);

  if (!response.ok) {
    const detail =
      (parsed && (parsed.detail || parsed.message)) ||
      text ||
      `Request failed (${response.status})`;
    throw new Error(detail);
  }

  return parsed;
}

