// services/domainService.js - Service for managing restricted email domains
import api from '../../../common/services/apiClient';

class DomainService {
  // Get all restricted domains with pagination
  async getRestrictedDomains(skip = 0, limit = 100, activeOnly = undefined) {
    try {
      const params = new URLSearchParams({
        skip: skip.toString(),
        limit: limit.toString(),
      });
      
      // Handle three states: true (active only), false (inactive only), undefined (all)
      if (activeOnly !== undefined) {
        params.append('active_only', activeOnly.toString());
      }

      const response = await api.get(`/admin/domains/restricted?${params}`);
      return response.data;
    } catch (error) {
      throw error;
    }
  }

  // Get a specific restricted domain by ID
  async getRestrictedDomainById(domainId) {
    try {
      const response = await api.get(`/admin/domains/restricted/${domainId}`);
      return response.data;
    } catch (error) {
      throw error;
    }
  }

  // Create a new restricted domain
  async createRestrictedDomain(domainData) {
    try {
      const response = await api.post('/admin/domains/restricted', domainData);
      return response.data;
    } catch (error) {
      throw error;
    }
  }

  // Update a restricted domain
  async updateRestrictedDomain(domainId, domainData) {
    try {
      const response = await api.put(`/admin/domains/restricted/${domainId}`, domainData);
      return response.data;
    } catch (error) {
      throw error;
    }
  }

  // Delete a restricted domain
  async deleteRestrictedDomain(domainId) {
    try {
      const response = await api.delete(`/admin/domains/restricted/${domainId}`);
      return response.data;
    } catch (error) {
      throw error;
    }
  }

  // Check if an email domain is restricted
  async checkDomainRestriction(email) {
    try {
      const response = await api.post('/admin/domains/check', { email });
      return response.data;
    } catch (error) {
      throw error;
    }
  }
}

export default new DomainService();
