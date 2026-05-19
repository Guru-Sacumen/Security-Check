import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { useSuperAdminPermissions } from "../../common/hooks/useSuperAdminPermissions";
import {
  Mail,
  User,
  Building2,
  Clock,
  CheckCircle,
  XCircle,
  Trash2,
  RotateCcw,
  Search,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
} from "lucide-react";
import apiClient from "../../common/services/apiClient";
import { logError } from "../../common/utils/errorHandler";

const statusConfig = {
  PENDING: {
    color: "bg-yellow-100 text-yellow-800",
    icon: Clock,
    label: "Pending",
  },
  APPROVED: {
    color: "bg-green-100 text-green-800",
    icon: CheckCircle,
    label: "Approved",
  },
  DECLINED: {
    color: "bg-red-100 text-red-800",
    icon: XCircle,
    label: "Declined",
  },
};

export default function AccessRequests() {
  const { hasPermission } = useSuperAdminPermissions();
  const navigate = useNavigate();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedRequests, setSelectedRequests] = useState(new Set());
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [isTrashView, setIsTrashView] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [loadingAction, setLoadingAction] = useState(null);

  const perPage = 10;

  useEffect(() => {
    fetchRequests();
  }, [currentPage, statusFilter, searchTerm, isTrashView]);

  const fetchRequests = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: currentPage,
        per_page: perPage,
        include_deleted: isTrashView,
      });

      if (statusFilter) {
        params.append("status", statusFilter);
      }

      if (searchTerm) {
        params.append("search", searchTerm);
      }

      const response = await apiClient.get(`/admin/access-requests?${params}`);
      setRequests(response.data.requests || []);
      setTotalCount(response.data.total || 0);
      setTotalPages(Math.ceil((response.data.total || 0) / perPage));
    } catch (error) {
      logError('AccessRequests.fetchRequests', error);
    } finally {
      setLoading(false);
    }
  };

  const handleCheckboxChange = (requestId) => {
    const newSelected = new Set(selectedRequests);
    if (newSelected.has(requestId)) {
      newSelected.delete(requestId);
    } else {
      newSelected.add(requestId);
    }
    setSelectedRequests(newSelected);
  };

  const handleSelectAll = () => {
    if (selectedRequests.size === requests.length) {
      setSelectedRequests(new Set());
    } else {
      setSelectedRequests(new Set(requests.map((req) => req.id)));
    }
  };

  const handleRowClick = (request) => {
    if (!isTrashView) {
      navigate(`/admin/access-requests/${request.id}`);
    }
  };

  const handleBulkTrash = async () => {
    if (selectedRequests.size === 0) return;

    setLoadingAction("trash");
    try {
      await apiClient.post("/admin/access-requests/bulk-trash", {
        request_ids: Array.from(selectedRequests),
      });
      setSelectedRequests(new Set());
      fetchRequests();
    } catch (error) {
      logError('AccessRequests.handleBulkTrash', error);
    } finally {
      setLoadingAction(null);
    }
  };

  const handleBulkRestore = async () => {
    if (selectedRequests.size === 0) return;

    setLoadingAction("restore");
    try {
      await apiClient.post("/admin/access-requests/bulk-restore", {
        request_ids: Array.from(selectedRequests),
      });
      setSelectedRequests(new Set());
      fetchRequests();
    } catch (error) {
      logError('AccessRequests.handleBulkRestore', error);
    } finally {
      setLoadingAction(null);
    }
  };

  const handleBulkPermanentDelete = async () => {
    if (selectedRequests.size === 0) return;

    if (
      !confirm(
        `Are you sure you want to permanently delete ${selectedRequests.size} request(s)? This action cannot be undone.`,
      )
    ) {
      return;
    }

    setLoadingAction("delete");
    try {
      await apiClient.delete("/admin/access-requests/bulk-permanent", {
        data: { request_ids: Array.from(selectedRequests) },
      });
      setSelectedRequests(new Set());
      fetchRequests();
    } catch (error) {
      logError('AccessRequests.handleBulkPermanentDelete', error);
    } finally {
      setLoadingAction(null);
    }
  };

  const handleSingleTrash = async (requestId) => {
    setLoadingAction(`trash-${requestId}`);
    try {
      await apiClient.post(`/admin/access-requests/${requestId}/trash`);
      fetchRequests();
    } catch (error) {
      logError('AccessRequests.handleSingleTrash', error);
    } finally {
      setLoadingAction(null);
    }
  };

  const handleSingleRestore = async (requestId) => {
    setLoadingAction(`restore-${requestId}`);
    try {
      await apiClient.post(`/admin/access-requests/${requestId}/restore`);
      fetchRequests();
    } catch (error) {
      logError('AccessRequests.handleSingleRestore', error);
    } finally {
      setLoadingAction(null);
    }
  };

  const handleSinglePermanentDelete = async (requestId) => {
    if (
      !confirm(
        "Are you sure you want to permanently delete this request? This action cannot be undone.",
      )
    ) {
      return;
    }

    setLoadingAction(`delete-${requestId}`);
    try {
      await apiClient.delete(`/admin/access-requests/${requestId}/permanent`);
      fetchRequests();
    } catch (error) {
      logError('AccessRequests.handleSinglePermanentDelete', error);
    } finally {
      setLoadingAction(null);
    }
  };

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const handlePageChange = (page) => {
    if (page >= 1 && page <= totalPages) {
      setCurrentPage(page);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
      className="p-6"
    >
      <div className="mb-6">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold text-gray-900">
            {isTrashView ? "Trash" : "Access Requests"}
          </h1>
          <button
            onClick={() => {
              setIsTrashView(!isTrashView);
              setCurrentPage(1);
              setSelectedRequests(new Set());
            }}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-colors duration-200 ${
              isTrashView
                ? "bg-gray-100 text-gray-700 hover:bg-gray-200"
                : "bg-red-50 text-red-700 hover:bg-red-100"
            }`}
          >
            <Trash2 className="w-4 h-4" />
            {isTrashView ? "Back to Requests" : "Trash"}
          </button>
        </div>

        {/* Filters and Search */}
        <div className="flex items-center gap-6 mb-6">
          <div className="relative" style={{ width: "500px" }}>
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
            <input
              type="text"
              placeholder="Search by company, name, or email..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full pl-10 pr-4 py-2 border border-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="px-3 py-2 border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">All Status</option>
            <option value="PENDING">Pending</option>
            <option value="APPROVED">Approved</option>
            <option value="DECLINED">Declined</option>
          </select>
        </div>

        {/* Selection Controls */}
        <div className="relative mb-6">
          <div className="flex items-center justify-between ml-[15px]">
            {/* Select All section moved to right */}
            <div className="flex items-center gap-5">
              <span className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={
                    selectedRequests.size === requests.length &&
                    requests.length > 0
                  }
                  onChange={handleSelectAll}
                  className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                  style={{ width: "18px", height: "18px" }}
                />
                <span className="text-sm text-gray-600">Select All</span>
              </span>

              {selectedRequests.size > 0 && hasPermission?.("approve_access_requests") && (
                <>
                  {isTrashView ? (
                    <>
                      <button
                        onClick={handleBulkRestore}
                        disabled={loadingAction === "restore"}
                        className="flex items-center gap-1 px-2 py-1 bg-green-50 text-green-700 rounded hover:bg-green-100 disabled:opacity-50 text-sm"
                      >
                        <RotateCcw className="w-3 h-3" />
                        {loadingAction === "restore"
                          ? "Restoring..."
                          : "Restore"}
                      </button>
                      <button
                        onClick={handleBulkPermanentDelete}
                        disabled={loadingAction === "delete"}
                        className="flex items-center gap-1 px-2 py-1 bg-red-50 text-red-700 rounded hover:bg-red-100 disabled:opacity-50 text-sm"
                      >
                        <AlertTriangle className="w-3 h-3" />
                        {loadingAction === "delete"
                          ? "Deleting..."
                          : "Delete Forever"}
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={handleBulkTrash}
                      disabled={loadingAction === "trash"}
                      className="flex items-center gap-1 px-2 py-1 bg-red-50 text-red-700 rounded hover:bg-red-100 disabled:opacity-50 text-sm"
                    >
                      <Trash2 className="w-3 h-3" />
                      {loadingAction === "trash"
                        ? "Moving..."
                        : "Move to Trash"}
                    </button>
                  )}
                </>
              )}
            </div>
            {/* Pagination on the right side */}
            {totalPages > 1 && (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handlePageChange(currentPage - 1)}
                  disabled={currentPage === 1}
                  className="p-1 border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <ChevronLeft className="w-3 h-3" />
                </button>

                <div className="text-sm text-gray-600">
                  {(currentPage - 1) * perPage + 1}-
                  {Math.min(currentPage * perPage, totalCount)} of {totalCount}
                </div>

                <button
                  onClick={() => handlePageChange(currentPage + 1)}
                  disabled={currentPage === totalPages}
                  className="p-1 border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <ChevronRight className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>

          {/* Center section for selected count only - moved up */}
          <div className="absolute left-1/2 transform -translate-x-1/2 -top-0">
            {selectedRequests.size > 0 && (
              <span className="text-sm text-gray-600 font-medium">
                {requests.filter(req => selectedRequests.has(req.id)).length} selected
              </span>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="bg-white rounded-lg shadow overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <tbody className="bg-white divide-y divide-gray-200">
                <AnimatePresence>
                  {requests.map((request) => (
                    <motion.tr
                      key={request.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className={`hover:bg-gray-50 group ${!isTrashView ? "cursor-pointer" : ""}`}
                      onClick={() => !isTrashView && handleRowClick(request)}
                    >
                      <td className="px-4 py-2">
                        <input
                          type="checkbox"
                          checked={selectedRequests.has(request.id)}
                          onChange={() => handleCheckboxChange(request.id)}
                          onClick={(e) => e.stopPropagation()}
                          className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                          style={{ width: "16px", height: "16px" }}
                        />
                      </td>
                      <td className="px-4 py-2">
                        <div className="flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-gray-400" />
                          <div>
                            <div className="font-medium text-gray-900 text-sm">
                              {request.company_name}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-2">
                        <div className="flex items-center gap-2">
                          <User className="w-4 h-4 text-gray-400" />
                          <div>
                            <div className="font-medium text-gray-900 text-sm">
                              {request.customer_name}
                            </div>
                            <div className="text-xs text-gray-500">
                              {request.email}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-2">
                        <div className="text-sm line-clamp-2 max-w-xs overflow-hidden" style={{color: '#626978', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical'}}>
                          {request.description}
                        </div>
                      </td>
                      <td className="px-4 py-2">
                        <span
                          className={`inline-flex items-center gap-1 px-1 py-0.5 rounded-full text-xs font-medium ${statusConfig[request.status]?.color}`}
                        >
                          {React.createElement(
                            statusConfig[request.status]?.icon,
                            { className: "w-3 h-3" },
                          )}
                          {statusConfig[request.status]?.label}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-xs text-gray-500">
                        {formatDate(request.created_at)}
                      </td>
                      <td className="px-4 py-2">
                        {hasPermission?.("approve_access_requests") && (
                        <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                          {isTrashView ? (
                            <>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSingleRestore(request.id);
                                }}
                                disabled={
                                  loadingAction === `restore-${request.id}`
                                }
                                className="text-green-600 hover:text-green-800 disabled:opacity-50"
                                title="Restore"
                              >
                                <RotateCcw className="w-4 h-4" />
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSinglePermanentDelete(request.id);
                                }}
                                disabled={
                                  loadingAction === `delete-${request.id}`
                                }
                                className="text-red-600 hover:text-red-800 disabled:opacity-50"
                                title="Delete Forever"
                              >
                                <AlertTriangle className="w-4 h-4" />
                              </button>
                            </>
                          ) : (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSingleTrash(request.id);
                              }}
                              disabled={loadingAction === `trash-${request.id}`}
                              className="text-red-600 hover:text-red-800 disabled:opacity-50"
                              title="Move to Trash"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      )}
                      </td>
                    </motion.tr>
                  ))}
                </AnimatePresence>
              </tbody>
            </table>
          </div>
        </div>

        {requests.length === 0 && !loading && (
          <div className="text-center py-12">
            <div className="text-gray-500">
              {isTrashView ? "No items in trash" : "No access requests found"}
            </div>
          </div>
        )}
      </div>
    </motion.div>
  );
}
