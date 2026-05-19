import { connectorsEndpoints } from "./endpoints";
import { httpJson } from "./shared/http";
import { normalizeApiOrigin, withAuth, authenticatedFetch } from "../../../../common/utils/apiUtils.js";

export const connectorsSuperadminApi = {
  getCatalog: (token, params = {}) => {
    const search = new URLSearchParams(
      Object.entries(params).reduce((acc, [k, v]) => {
        if (v !== undefined && v !== null && v !== "") acc[k] = String(v);
        return acc;
      }, {}),
    ).toString();
    const path = `${connectorsEndpoints.superadminCatalog()}${search ? `?${search}` : ""}`;
    return httpJson(path, { token });
  },

  createCatalogEntry: (token, payload) =>
    httpJson(connectorsEndpoints.superadminCatalog(), {
      token,
      method: "POST",
      body: payload,
    }),

  updateCatalogEntry: (connectorId, token, payload) =>
    httpJson(connectorsEndpoints.superadminCatalogById(connectorId), {
      token,
      method: "PATCH",
      body: payload,
    }),

  deleteCatalogEntry: (connectorId, token) =>
    httpJson(connectorsEndpoints.superadminCatalogById(connectorId), {
      token,
      method: "DELETE",
    }),

  listRequests: (token, params = {}) => {
    const search = new URLSearchParams(
      Object.entries(params).reduce((acc, [k, v]) => {
        if (v !== undefined && v !== null && v !== "") acc[k] = String(v);
        return acc;
      }, {}),
    ).toString();
    const path = `${connectorsEndpoints.superadminRequests()}${search ? `?${search}` : ""}`;
    return httpJson(path, { token });
  },

  decideRequest: (requestId, token, payload) =>
    httpJson(connectorsEndpoints.superadminRequestById(requestId), {
      token,
      method: "PATCH",
      body: payload,
    }),

  addRequestNote: (requestId, token, note) =>
    httpJson(connectorsEndpoints.superadminRequestNotes(requestId), {
      token,
      method: "POST",
      body: { note },
    }),

  uploadCatalogAsset: async (token, file, kind = "logo") => {
    const formData = new FormData();
    formData.append("asset", file);
    const query = new URLSearchParams({ kind }).toString();
    const apiUrl = normalizeApiOrigin();
    const response = await authenticatedFetch(
      `${apiUrl}${connectorsEndpoints.superadminCatalogAssets()}?${query}`,
      withAuth(token, {
        method: "POST",
        body: formData,
      }),
    );
    if (!response.ok) {
      const text = await response.text();
      throw new Error(text || "Failed to upload asset");
    }
    return response.json();
  },

  uploadCatalogExcel: async (token, file) => {
    const formData = new FormData();
    formData.append("workbook", file);
    const apiUrl = normalizeApiOrigin();
    const response = await authenticatedFetch(
      `${apiUrl}${connectorsEndpoints.superadminCatalogImportExcel()}`,
      withAuth(token, {
        method: "POST",
        body: formData,
      }),
    );
    if (!response.ok) {
      const text = await response.text();
      throw new Error(text || "Failed to import Excel");
    }
    return response.json();
  },
};

