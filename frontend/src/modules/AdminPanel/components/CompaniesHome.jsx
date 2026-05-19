import React, { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import CompanyForm from "./CompanyForm";
import { Dialog, DialogTitle, DialogContent, IconButton } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import CompanyOverview from "./CompanyOverview";
import {
  Building2,
  Users,
  Zap,
  ArrowRight,
  ChevronRight,
  Copy,
  ShieldCheck,
} from "lucide-react";
import { logError, copyToClipboard } from "../../../common/utils/errorHandler";
import { useSuperAdminPermissions } from "../../../common/hooks/useSuperAdminPermissions";

const CompaniesHome = ({
  isSuper = false,
  oauthUsers = [],
  showCompanyForm = false,
  companySearch = "",
  filteredCompanies = [],
  companies = [],
  companiesPagination = {},
  onBackToLanding,
  onToggleCompanyForm,
  onCompanySearch,
  onOpenCompany,
  onSwitchToCompany,
  setCompanies,
  token,
  connectorCatalog,
  onCompanyCreated,
  fetchCompaniesList,
}) => {
  const { hasPermission } = useSuperAdminPermissions();
  const [searchParams, setSearchParams] = useSearchParams();
  const [copiedId, setCopiedId] = useState(null);
  const [currentPage, setCurrentPage] = useState(parseInt(searchParams.get('page')) || 1);
  const [itemsPerPage] = useState(10);
  const [loading, setLoading] = useState(false);

  // Initialize page from URL on component mount and when URL changes
  useEffect(() => {
    const pageFromUrl = parseInt(searchParams.get('page')) || 1;
    if (pageFromUrl !== currentPage) {
      setCurrentPage(pageFromUrl);
    }
  }, [searchParams, currentPage]); // Listen to URL changes

  // Fetch companies when page changes
  useEffect(() => {
    const loadCompanies = async () => {
      setLoading(true);
      try {
        await fetchCompaniesList(currentPage, itemsPerPage);
      } catch (error) {
        logError('Failed to fetch companies:', error);
      } finally {
        setLoading(false);
      }
    };

    if (isSuper && currentPage) {
      loadCompanies();
    }
  }, [currentPage, itemsPerPage, isSuper, fetchCompaniesList]);

  
  const handleCopyId = async (id, e) => {
    e.stopPropagation();
    const button = e.currentTarget;
    const originalColor = button.style.color;
    
    const success = await copyToClipboard(id || 'N/A', 'CompaniesHome.handleCopyId');
    
    if (success) {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } else {
      // Show user feedback that copy failed
      button.style.color = '#ef4444';
      setTimeout(() => {
        button.style.color = originalColor;
      }, 2000);
    }
  };

  // Ensure arrays are properly handled
  const safeFilteredCompanies = Array.isArray(filteredCompanies) ? filteredCompanies : [];
  const safeCompanies = Array.isArray(companies) ? companies : [];

  // Use backend pagination data
  const totalPages = companiesPagination.totalPages || Math.ceil(safeFilteredCompanies.length / itemsPerPage);
  const currentItems = safeFilteredCompanies; // Use filtered companies for display

  const handlePageChange = (pageNumber) => {
    setCurrentPage(pageNumber);
    // Update URL to reflect new page
    const newParams = new URLSearchParams(searchParams);
    newParams.set('page', pageNumber.toString());
    setSearchParams(newParams);
  };

  const handlePrevPage = () => {
    if (currentPage > 1) {
      const newPage = currentPage - 1;
      setCurrentPage(newPage);
      // Update URL to reflect new page
      const newParams = new URLSearchParams(searchParams);
      newParams.set('page', newPage.toString());
      setSearchParams(newParams);
    }
  };

  const handleNextPage = () => {
    if (currentPage < totalPages) {
      const newPage = currentPage + 1;
      setCurrentPage(newPage);
      // Update URL to reflect new page
      const newParams = new URLSearchParams(searchParams);
      newParams.set('page', newPage.toString());
      setSearchParams(newParams);
    }
  };

  // Function to generate compact pagination numbers
  const getPaginationNumbers = (current, total) => {
    if (total <= 7) {
      return Array.from({ length: total }, (_, i) => i + 1);
    }

    const result = [];
    const showEllipsis = '...';

    // Always show first page
    result.push(1);

    // Show ellipsis if current page is far from start
    if (current > 4) {
      result.push(showEllipsis);
    }

    // Show pages around current page
    const start = Math.max(2, current - 2);
    const end = Math.min(total - 1, current + 2);

    for (let i = start; i <= end; i++) {
      result.push(i);
    }

    // Show ellipsis if current page is far from end
    if (current < total - 3) {
      result.push(showEllipsis);
    }

    // Always show last page
    if (total > 1) {
      result.push(total);
    }

    return result;
  };

  return (
    <section className="companies-home">
      <div className="flex items-center justify-between mb-9">
        <div>
          <h1 className="font-display text-2xl font-bold mb-1">
            Companies Maintain
          </h1>
          <p className="text-[#171717] text-sm">
            Manage and switch between tenant companies for monitoring,
            management, and support purposes.
          </p>
        </div>
        {hasPermission?.("create_companies") && (
          <button
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-[white] text-xs font-semibold hover:brightness-110 transition-all"
            style={{ backgroundColor: "#4c44e4" }}
            onClick={onToggleCompanyForm}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="lucide lucide-plus w-3.5 h-3.5"
            >
              <path d="M5 12h14"></path>
              <path d="M12 5v14"></path>
            </svg>
            Create Company
          </button>
        )}
      </div>
      {/* Switch Mechanism Info */}
      <div className="multi-tenant-info">
        <ShieldCheck size={20} className="info-icon" />
        <div className="info-content">
          <strong className="info-title">Multi-Tenant Switch:</strong>
          <span className="info-description">
            Enables the Super Admin to temporarily impersonate a tenant to
            access their workspace for monitoring, management, or support
            purposes.
          </span>
        </div>
      </div>

      {/* Only show Create Company button for superadmin */}
      {isSuper && (
        <div
          className="companies-home-actions"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: "10px",
            gap: "20px",
            flexWrap: "wrap",
          }}
        >
          <div style={{ flex: 1, minWidth: "300px", maxWidth: "500px" }}>
            <label
              style={{
                display: "block",
                marginBottom: "8px",
                fontSize: "14px",
                fontWeight: "500",
                color: "#6b7280",
              }}
            >
              Search Company
            </label>
            <div style={{ position: "relative" }}>
              <input
                type="search"
                placeholder="Search by company name or tenant id"
                value={companySearch}
                onChange={(e) => onCompanySearch(e.target.value)}
                style={{
                  width: "100%",
                  padding: "12px 16px",
                  border: "1px solid #e5e7eb",
                  borderRadius: "8px",
                  fontSize: "14px",
                  outline: "none",
                  transition: "all 0.2s ease",
                  backgroundColor: "#ffffff",
                }}
                onFocus={(e) => {
                  e.target.style.borderColor = "#8b5cf6";
                  e.target.style.boxShadow =
                    "0 0 0 3px rgba(139, 92, 246, 0.1)";
                }}
                onBlur={(e) => {
                  e.target.style.borderColor = "#e5e7eb";
                  e.target.style.boxShadow = "none";
                }}
              />
            </div>
          </div>
          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
            }}
          >
            <div
              className="companies-count-pill"
              style={{
                padding: "6px 12px",
                backgroundColor: "#f3f4f6",
                borderRadius: "16px",
                fontSize: "12px",
                fontWeight: "500",
                color: "#6b7280",
                whiteSpace: "nowrap",
              }}
            >
              Showing {((currentPage - 1) * itemsPerPage) + 1}-{Math.min(currentPage * itemsPerPage, companiesPagination.total || safeCompanies.length)} of {companiesPagination.total || safeCompanies.length}
            </div>
          </div>
        </div>
      )}

      {/* {isSuper && oauthUsers.length > 0 && (
        <div className="oauth-users-panel">
          <h2>External Users</h2>
          <ul>
            {oauthUsers.map((u) => (
              <li key={u.id}>{u.email} ({u.auth_provider})</li>
            ))}
          </ul>
        </div>
      )} */}

      {/* Only show Companies content - no tabs */}
      <div className="detail-panel">
        {safeCompanies.length === 0 ? (
          <div
            className="empty-state"
            style={{
              textAlign: "center",
              padding: "48px 24px",
              backgroundColor: "#f9fafb",
              borderRadius: "12px",
              border: "1px solid #e5e7eb",
            }}
          >
            <div
              style={{
                fontSize: "16px",
                color: "#6b7280",
                marginBottom: "8px",
              }}
            >
              No companies exist.
            </div>
            <div style={{ fontSize: "14px", color: "#9ca3af" }}>
              Create a company to get started.
            </div>
          </div>
        ) : safeFilteredCompanies.length === 0 ? (
          <div
            className="empty-state"
            style={{
              textAlign: "center",
              padding: "48px 24px",
              backgroundColor: "#f9fafb",
              borderRadius: "12px",
              border: "1px solid #e5e7eb",
            }}
          >
            <div
              style={{
                fontSize: "16px",
                color: "#6b7280",
                marginBottom: "8px",
              }}
            >
              No company matches the current search.
            </div>
            <div style={{ fontSize: "14px", color: "#9ca3af" }}>
              Try adjusting your search criteria.
            </div>
          </div>
        ) : (
          <div className="company-cards-grid">
            {loading ? (
              // Loading skeleton
              Array.from({ length: itemsPerPage }, (_, index) => (
                <div key={`skeleton-${index}`} className="company-card-wrapper">
                  <div className="company-card">
                    <div className="company-card-header">
                      <div className="company-card-icon skeleton" />
                      <div className="company-card-content">
                        <h3 className="company-card-title skeleton">Loading...</h3>
                        <div className="company-card-meta skeleton">...</div>
                      </div>
                    </div>
                  </div>
                </div>
              ))
            ) : (
              currentItems.map((company) => (
                <div key={company.id} className="company-card-wrapper">
                  <div className="company-card">
                    {/* Company Icon and Name */}
                    <div className="company-card-header">
                      <div className="company-card-icon">
                        {company.name?.charAt(0)?.toUpperCase() || '?'}
                      </div>
                      <div className="company-card-content">
                        <h3
                          className="company-card-title"
                          onClick={() => onOpenCompany?.(company.id)}
                        >
                          {company.name || 'Unknown Company'}
                        </h3>
                        <div className="company-card-meta">
                          <span>{company.id || 'N/A'}</span>
                          <button
                            onClick={(e) => handleCopyId(company.id || 'N/A', e)}
                            className="copy-btn"
                            title="Copy tenant ID"
                          >
                            <Copy size={12} />
                          </button>
                          {copiedId === company.id && (
                            <div
                              style={{
                                position: "absolute",
                                top: "50%",
                                left: "18px",
                                transform: "translateY(-50%)",
                                backgroundColor: "#1f2937",
                                color: "#ffffff",
                                padding: "3px 6px",
                                borderRadius: "3px",
                                fontSize: "10px",
                                fontWeight: "500",
                                whiteSpace: "nowrap",
                                zIndex: 1000,
                                boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
                                animation: "fadeIn 0.2s ease",
                              }}
                            >
                              Copied!
                              <div
                                style={{
                                  position: "absolute",
                                  top: "50%",
                                  left: "-3px",
                                  transform: "translateY(-50%)",
                                  width: "0",
                                  height: "0",
                                  borderTop: "3px solid transparent",
                                  borderBottom: "3px solid transparent",
                                  borderRight: "3px solid #1f2937",
                                }}
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Switch Button on next line */}
                    {isSuper && (
                      <div className="company-card-actions">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onSwitchToCompany?.(company.id, company.name);
                          }}
                          className="switch-btn"
                        >
                          <ChevronRight size={14} />
                          Switch
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="admin-pagination-container">
            <button
              className="admin-pagination-btn prev-btn"
              onClick={handlePrevPage}
              disabled={currentPage === 1}
            >
              Previous
            </button>
            
            <div className="admin-pagination-numbers">
              {getPaginationNumbers(currentPage, totalPages).map((pageNumber, index) => {
                if (pageNumber === '...') {
                  return (
                    <span key={`ellipsis-${index}`} className="admin-pagination-ellipsis">
                      ...
                    </span>
                  );
                }
                return (
                  <button
                    key={pageNumber}
                    className={`admin-pagination-number ${currentPage === pageNumber ? 'active' : ''}`}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      handlePageChange(pageNumber);
                    }}
                    type="button"
                  >
                    {pageNumber}
                  </button>
                );
              })}
            </div>
            
            <button
              className="admin-pagination-btn next-btn"
              onClick={handleNextPage}
              disabled={currentPage === totalPages}
            >
              Next
            </button>
          </div>
        )}
      </div>

      {/* Only show Company Creation Dialog for superadmin */}
      {isSuper && (
        <Dialog
          open={showCompanyForm}
          onClose={onToggleCompanyForm}
          PaperProps={{
            sx: {
              width: "900px",
              maxWidth: "95vw",
            },
          }}
        >
          <DialogTitle>
            Create New Company
            <IconButton
              aria-label="close"
              onClick={onToggleCompanyForm}
              sx={{
                position: "absolute",
                right: 8,
                top: 8,
                color: (theme) => theme.palette.grey[500],
              }}
            >
              <CloseIcon />
            </IconButton>
          </DialogTitle>
          <DialogContent>
            <CompanyForm
              setCompanies={setCompanies}
              token={token}
              connectorCatalog={connectorCatalog}
              onSuccess={(tenantId) => {
                onToggleCompanyForm();
                onCompanyCreated(tenantId);
              }}
            />
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
};

export default CompaniesHome;
