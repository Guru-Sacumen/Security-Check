import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useSuperAdminPermissions } from '../../common/hooks/useSuperAdminPermissions';
import { 
  ArrowLeft,
  Building2, 
  User, 
  Mail, 
  Phone, 
  MapPin, 
  Briefcase, 
  FileText,
  CheckCircle,
  XCircle,
  Clock,
  Send,
  Edit,
  MessageSquare,
  History,
  Copy,
  X,
  Trash2,
  Plus,
  Eye
} from 'lucide-react';
import apiClient from '../../common/services/apiClient';
import CompanyForm from '../../modules/AdminPanel/components/CompanyForm';
import { logError, copyToClipboard } from '../../common/utils/errorHandler';

const statusConfig = {
  PENDING: { color: 'bg-yellow-100 text-yellow-800', icon: Clock, label: 'Pending' },
  APPROVED: { color: 'bg-green-100 text-green-800', icon: CheckCircle, label: 'Approved' },
  DECLINED: { color: 'bg-red-100 text-red-800', icon: XCircle, label: 'Declined' }
};

export default function AccessRequestDetail() {
  const { hasPermission } = useSuperAdminPermissions();
  const { requestId } = useParams();
  const navigate = useNavigate();
  const [request, setRequest] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showDecisionModal, setShowDecisionModal] = useState(false);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [decisionForm, setDecisionForm] = useState({
    status: '',
    approval_note: ''
  });
  const [isSubmittingDecision, setIsSubmittingDecision] = useState(false);
  const [emailForm, setEmailForm] = useState({
    subject: '',
    message: ''
  });
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [isMovingToTrash, setIsMovingToTrash] = useState(false);
  const [activeTab, setActiveTab] = useState('actions');
  const [emailHistory, setEmailHistory] = useState([]);
  const [emailHistoryPage, setEmailHistoryPage] = useState(1);
  const [emailHistoryTotal, setEmailHistoryTotal] = useState(0);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMoreEmails, setHasMoreEmails] = useState(true);
  const [copiedField, setCopiedField] = useState(null);
  const [showCreateCompanyModal, setShowCreateCompanyModal] = useState(false);
  const [companyCreated, setCompanyCreated] = useState(false);
  const [createdTenantId, setCreatedTenantId] = useState(null);

  useEffect(() => {
    fetchRequestDetail();
    fetchEmailHistory();
  }, [requestId]);

  const checkIfCompanyCreated = () => {
    try {
      // Check localStorage for company creation status
      const storedStatus = localStorage.getItem(`company_created_${requestId}`);
      if (storedStatus) {
        const statusData = JSON.parse(storedStatus);
        setCompanyCreated(true);
        setCreatedTenantId(statusData.tenant_id);
      }
    } catch (error) {
      logError('AccessRequestDetail.checkIfCompanyCreated', error);
    }
  };

  const fetchRequestDetail = async () => {
    setLoading(true);
    try {
      const response = await apiClient.get(`/admin/access-requests/${requestId}`);
      const requestData = response.data;
      setRequest(requestData);
      
      // Check if this request already has a tenant_id (company created)
      if (requestData.tenant_id) {
        setCompanyCreated(true);
        setCreatedTenantId(requestData.tenant_id);
      } else {
        // Check localStorage as fallback
        checkIfCompanyCreated();
      }
    } catch (error) {
      logError('AccessRequestDetail.fetchRequestDetail', error);
      navigate('/admin/access-requests');
    } finally {
      setLoading(false);
    }
  };

  const fetchEmailHistory = async (page = 1, append = false) => {
    try {
      const response = await apiClient.get(`/admin/access-requests/${requestId}/email-history?page=${page}&per_page=7`);
      const newEmails = response.data.emails || [];
      
      if (append) {
        setEmailHistory(prev => [...prev, ...newEmails]);
      } else {
        setEmailHistory(newEmails);
        setEmailHistoryPage(1);
      }
      
      setEmailHistoryTotal(response.data.total || 0);
      
      // Check if there are more emails to load
      setHasMoreEmails(newEmails.length === 7 && (emailHistory.length + newEmails.length) < response.data.total);
      
    } catch (error) {
      logError('AccessRequestDetail.fetchEmailHistory', error);
      // Set empty array on error to prevent UI issues
      if (!append) {
        setEmailHistory([]);
        setEmailHistoryTotal(0);
        setHasMoreEmails(false);
      }
    }
  };

  const handleDirectApproval = async () => {
    if (!request || isSubmittingDecision) return;
    
    // Just open create company modal without calling approve endpoint
    setShowCreateCompanyModal(true);
  };

  const handleDecision = async () => {
    if (!request || !decisionForm.status || isSubmittingDecision) return;

    setIsSubmittingDecision(true);
    
    try {
      await apiClient.post(`/admin/access-requests/${request.id}/decision`, decisionForm);
      
      // Reset form and close modal
      setDecisionForm({ status: '', approval_note: '' });
      setShowDecisionModal(false);
      setIsSubmittingDecision(false);
      
      // Refresh the request data
      await fetchRequestDetail();
      
      // Refresh email history to show the automatic email
      await fetchEmailHistory();
      
      // If approved, automatically open create company modal
      if (decisionForm.status === 'APPROVED') {
        setShowCreateCompanyModal(true);
      } else {
        // Show success message for declined requests
        alert(`Request ${decisionForm.status.toLowerCase()} successfully!`);
      }
      
    } catch (error) {
      logError('AccessRequestDetail.handleDecision', error);
      setIsSubmittingDecision(false);
      alert('Failed to submit decision. Please try again.');
    }
  };

  const handleSendEmail = async () => {
    if (!request || !emailForm.subject || !emailForm.message || isSendingEmail) return;

    setIsSendingEmail(true);
    
    try {
      await apiClient.post(`/admin/access-requests/${request.id}/send-email`, emailForm);
      
      // Reset form and close modal
      setEmailForm({ subject: '', message: '' });
      setShowEmailModal(false);
      setIsSendingEmail(false);
      
      // Refresh email history to show the newly sent email
      await fetchEmailHistory();
      
      // Show success message
      alert('Email sent successfully!');
      
    } catch (error) {
      logError('AccessRequestDetail.handleSendEmail', error);
      setIsSendingEmail(false);
      alert('Failed to send email. Please try again.');
    }
  };

  const handleMoveToTrash = async () => {
    if (!request || isMovingToTrash) return;

    if (!confirm('Are you sure you want to move this request to trash? You can restore it later from the trash section.')) {
      return;
    }

    setIsMovingToTrash(true);
    
    try {
      await apiClient.post(`/admin/access-requests/${request.id}/trash`);
      
      // Show success message and navigate back
      alert('Request moved to trash successfully!');
      navigate('/admin/access-requests');
      
    } catch (error) {
      logError('AccessRequestDetail.handleMoveToTrash', error);
      alert('Failed to move to trash. Please try again.');
    } finally {
      setIsMovingToTrash(false);
    }
  };

  const loadMoreEmails = async () => {
    if (!hasMoreEmails || isLoadingMore) return;
    
    setIsLoadingMore(true);
    const nextPage = emailHistoryPage + 1;
    await fetchEmailHistory(nextPage, true);
    setEmailHistoryPage(nextPage);
    setIsLoadingMore(false);
  };

  const handleScroll = (e) => {
    const { scrollTop, scrollHeight, clientHeight } = e.target;
    // Load more when scrolled to 80% of the container
    if (scrollHeight - scrollTop <= clientHeight * 1.2 && hasMoreEmails && !isLoadingMore) {
      loadMoreEmails();
    }
  };

  const copyToClipboardLocal = async (text, fieldType) => {
    const success = await copyToClipboard(text, 'AccessRequestDetail.copyToClipboard');
    if (success) {
      setCopiedField(fieldType);
      // Reset copied status after 2 seconds
      setTimeout(() => setCopiedField(null), 2000);
    }
  };

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  if (loading) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        </div>
      </div>
    );
  }

  if (!request) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <div className="text-center py-12">
          <h3 className="text-lg font-medium text-gray-900 mb-2">Request not found</h3>
          <p className="text-gray-500">The requested access request could not be found.</p>
          <button
            onClick={() => navigate('/admin/access-requests')}
            className="mt-4 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
          >
            Back to Requests
          </button>
        </div>
      </div>
    );
  }

  const StatusIcon = statusConfig[request.status]?.icon || Clock;
  const statusStyle = statusConfig[request.status]?.color || 'bg-gray-100 text-gray-800';

  return (
    <div className="p-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-4">
            <button
              onClick={() => navigate('/admin/access-requests')}
              className="flex items-center gap-2 text-gray-600 hover:text-gray-900 transition-colors duration-200"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="text-sm font-medium">Back to Requests</span>
            </button>
          </div>
          <div className="flex items-center">
            {companyCreated && createdTenantId && (
              <div className="flex items-center gap-2 mr-3 p-2 bg-green-50 rounded-lg">
                <span className="text-xs font-medium text-green-800">Tenant ID:</span>
                <span className="font-mono text-xs bg-green-100 px-2 py-1 rounded">{createdTenantId}</span>
                <button
                  onClick={() => copyToClipboardLocal(createdTenantId, 'tenantId')}
                  className="p-1 text-green-600 hover:text-green-800 transition-colors duration-200"
                  title="Copy tenant ID"
                >
                  {copiedField === 'tenantId' ? (
                    <div className="flex items-center gap-1">
                      <CheckCircle className="w-3 h-3" />
                      <span className="text-xs">Copied!</span>
                    </div>
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                </button>
              </div>
            )}
            {hasPermission?.("approve_access_requests") && (
              <button
                onClick={handleMoveToTrash}
                disabled={isMovingToTrash}
                className="flex items-center justify-center w-8 h-8 text-red-600 hover:text-red-800 hover:bg-red-50 rounded-lg transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                title="Move to Trash"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 mb-2">Access Request Details</h1>
            <p className="text-gray-600">Review and manage this access request</p>
          </div>
          <span className={`inline-flex items-center gap-1 px-3 py-2 rounded-full text-sm font-medium ${statusStyle}`}>
            <StatusIcon className="w-4 h-4" />
            {statusConfig[request.status]?.label}
          </span>
        </div>
      </div>

      {/* Main Content Layout */}
      <div className="flex gap-6">
        {/* Left Side - Main Content */}
        <div className="flex-1">
          <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
            {/* Company Information */}
            <div className="p-6 border-b border-gray-200">
              <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <Building2 className="w-5 h-5 text-gray-400" />
                Company Information
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="text-sm font-medium text-gray-500">Company Name</label>
                  <p className="text-gray-900 font-medium">{request.company_name}</p>
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-500">Company Address</label>
                  <p className="text-gray-900 whitespace-pre-wrap">{request.company_address || 'N/A'}</p>
                </div>
              </div>
            </div>

            {/* Contact Information */}
            <div className="p-6 border-b border-gray-200">
              <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <User className="w-5 h-5 text-gray-400" />
                Contact Information
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="text-sm font-medium text-gray-500">Customer Name</label>
                  <p className="text-gray-900 font-medium">{request.customer_name}</p>
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-500">Designation</label>
                  <p className="text-gray-900">{request.designation || 'N/A'}</p>
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-500">Email Address</label>
                  <div className="flex items-center gap-2">
                    <Mail className="w-4 h-4 text-gray-500" />
                    <span className="text-gray-900">{request.email}</span>
                    <button
                      onClick={() => copyToClipboardLocal(request.email, 'email')}
                      className="p-1 text-gray-400 hover:text-gray-600 transition-colors duration-200"
                      title="Copy email"
                    >
                      {copiedField === 'email' ? (
                        <div className="flex items-center gap-1 text-green-600">
                          <CheckCircle className="w-4 h-4" />
                          <span className="text-xs">Copied!</span>
                        </div>
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-500">Mobile Number</label>
                  <div className="flex items-center gap-2">
                    <Phone className="w-4 h-4 text-gray-400" />
                    <p className="text-gray-900">{request.mobile_number || 'N/A'}</p>
                    {request.mobile_number && (
                      <button
                        onClick={() => copyToClipboardLocal(request.mobile_number, 'phone')}
                        className="p-1 text-gray-400 hover:text-gray-600 transition-colors duration-200"
                        title="Copy phone number"
                      >
                        {copiedField === 'phone' ? (
                          <div className="flex items-center gap-1 text-green-600">
                            <CheckCircle className="w-4 h-4" />
                            <span className="text-xs">Copied!</span>
                          </div>
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Request Description */}
            <div className="p-6 border-b border-gray-200">
              <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <FileText className="w-5 h-5 text-gray-400" />
                Request Description
              </h2>
              <p className="text-gray-900 whitespace-pre-wrap bg-gray-50 p-4 rounded-lg">
                {request.description}
              </p>
            </div>

            {/* Request Timeline */}
            <div className="p-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <Clock className="w-5 h-5 text-gray-400" />
                Request Timeline
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="text-sm font-medium text-gray-500">Submitted At</label>
                  <p className="text-gray-900">{formatDate(request.created_at)}</p>
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-500">Last Updated</label>
                  <p className="text-gray-900">{formatDate(request.updated_at)}</p>
                </div>
                {request.approved_at && (
                  <div>
                    <label className="text-sm font-medium text-gray-500">Processed At</label>
                    <p className="text-gray-900">{formatDate(request.approved_at)}</p>
                  </div>
                )}
              </div>
              
              {request.status !== 'PENDING' && (
                <div className="mt-6 pt-6 border-t border-gray-200">
                  <h3 className="text-md font-semibold text-gray-900 mb-4">Processing Information</h3>
                  {request.approval_note && (
                    <div className="mb-4">
                      <label className="text-sm font-medium text-gray-500">Approval Note</label>
                      <p className="text-gray-900 whitespace-pre-wrap bg-gray-50 p-4 rounded-lg mt-1">
                        {request.approval_note}
                      </p>
                    </div>
                  )}
                  {request.approved_by_user && (
                    <div>
                      <label className="text-sm font-medium text-gray-500">Processed By</label>
                      <p className="text-gray-900">{request.approved_by_user.name || 'Admin User'}</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Side - Actions Panel */}
        <div className="w-80">
          <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
            {/* Tabs */}
            <div className="border-b border-gray-200">
              <nav className="flex -mb-px">
                <button
                  onClick={() => setActiveTab('actions')}
                  className={`flex-1 py-3 px-4 text-center border-b-2 font-medium text-sm ${
                    activeTab === 'actions'
                      ? 'border-blue-500 text-blue-600'
                      : 'border-transparent text-gray-500 hover:text-gray-700'
                  }`}
                >
                  Actions
                </button>
                <button
                  onClick={() => setActiveTab('email-history')}
                  className={`flex-1 py-3 px-4 text-center border-b-2 font-medium text-sm ${
                    activeTab === 'email-history'
                      ? 'border-blue-500 text-blue-600'
                      : 'border-transparent text-gray-500 hover:text-gray-700'
                  }`}
                >
                  Email History
                </button>
              </nav>
            </div>

            {/* Tab Content */}
            <div className="p-4">
              {activeTab === 'actions' && (
                <div className="space-y-3">
                  {/* Status Options */}
                  <div>
                    <h3 className="text-sm font-medium text-gray-700 mb-3">Status Options</h3>
                    <div className="space-y-2">
                      {request.status === 'PENDING' && hasPermission?.("approve_access_requests") && (
                        <>
                          <button
                            onClick={() => {
                              // Auto-approve and open create company modal
                              handleDirectApproval();
                            }}
                            disabled={isSubmittingDecision}
                            className="w-full flex items-center gap-2 px-3 py-2 bg-green-50 text-green-700 rounded-lg hover:bg-green-100 transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            <CheckCircle className="w-4 h-4" />
                            {isSubmittingDecision ? 'Processing...' : 'Approve Request'}
                          </button>
                          <button
                            onClick={() => {
                              setDecisionForm({ status: 'DECLINED', approval_note: '' });
                              setShowDecisionModal(true);
                            }}
                            disabled={isSubmittingDecision}
                            className="w-full flex items-center gap-2 px-3 py-2 bg-red-50 text-red-700 rounded-lg hover:bg-red-100 transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            <XCircle className="w-4 h-4" />
                            {isSubmittingDecision ? 'Processing...' : 'Decline Request'}
                          </button>
                        </>
                      )}
                      {request.status === 'APPROVED' && (
                        <div className="px-3 py-2 bg-green-50 text-green-700 rounded-lg">
                          <CheckCircle className="w-4 h-4 inline mr-2" />
                          Approved
                        </div>
                      )}
                      {request.status === 'DECLINED' && (
                        <div className="px-3 py-2 bg-red-50 text-red-700 rounded-lg">
                          <XCircle className="w-4 h-4 inline mr-2" />
                          Declined
                        </div>
                      )}
                    </div>
                  </div>

                  {hasPermission?.("approve_access_requests") && (
                  <div>
                    <h3 className="text-sm font-medium text-gray-700 mb-3">Communication</h3>
                    <button
                      onClick={() => setShowEmailModal(true)}
                      disabled={isSendingEmail}
                      className="w-full flex items-center gap-2 px-3 py-2 bg-blue-50 text-blue-700 rounded-lg hover:bg-blue-100 transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Send className="w-4 h-4" />
                      {isSendingEmail ? 'Sending...' : 'Send Email'}
                    </button>
                  </div>
                )}

                </div>
              )}

              {activeTab === 'email-history' && (
                <div>
                  <h3 className="text-sm font-medium text-gray-700 mb-3">
                    Complete Email History 
                    {emailHistoryTotal > 0 && (
                      <span className="text-xs text-gray-500 ml-2">
                        ({emailHistory.length} of {emailHistoryTotal})
                      </span>
                    )}
                  </h3>
                  <div 
                    className="border border-gray-200 rounded-lg overflow-hidden"
                    style={{ height: '390px' }}
                  >
                    <div 
                      className="h-full overflow-y-auto p-3"
                      onScroll={handleScroll}
                    >
                      {emailHistory.length === 0 ? (
                        <p className="text-sm text-gray-500 text-center py-4">No emails sent yet</p>
                      ) : (
                        <div className="space-y-3">
                          {emailHistory.map((email) => (
                            <div key={email.id} className="border border-gray-200 rounded-lg p-3">
                              <div className="mb-2">
                                <div className="flex items-start justify-between mb-1">
                                  <h4 className="text-sm font-medium text-gray-900 flex-1 mr-2">
                                    {email.subject}
                                  </h4>
                                  {email.email_type === 'automatic' && (
                                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium bg-purple-100 text-purple-800">
                                      System Email
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-gray-600 line-clamp-2">
                                  {email.message}
                                </p>
                              </div>
                              <div className="flex items-center gap-2 text-xs text-gray-500">
                                <Send className="w-3 h-3" />
                                <span>{formatDate(email.sent_at)}</span>
                                {email.email_type === 'automatic' && (
                                  <span className="text-purple-600">• Automated response</span>
                                )}
                              </div>
                            </div>
                          ))}
                          
                          {/* Loading indicator */}
                          {isLoadingMore && (
                            <div className="text-center py-3">
                              <div className="inline-flex items-center gap-2 text-sm text-gray-500">
                                <div className="w-4 h-4 border-2 border-gray-300 border-t-blue-600 rounded-full animate-spin"></div>
                                Loading more emails...
                              </div>
                            </div>
                          )}
                          
                          {/* End indicator */}
                          {!hasMoreEmails && emailHistory.length > 0 && (
                            <div className="text-center py-3">
                              <p className="text-xs text-gray-500">
                                {emailHistory.length >= emailHistoryTotal 
                                  ? `All ${emailHistoryTotal} emails loaded`
                                  : 'No more emails to load'
                                }
                              </p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Decision Modal */}
      {showDecisionModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-lg max-w-md w-full p-6"
          >
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold text-gray-900">Make Decision</h2>
              <button
                onClick={() => !isSubmittingDecision && setShowDecisionModal(false)}
                disabled={isSubmittingDecision}
                className={`text-gray-400 hover:text-gray-600 transition-colors duration-200 ${
                  isSubmittingDecision ? 'cursor-not-allowed opacity-50' : ''
                }`}
              >
                <XCircle className="w-6 h-6" />
              </button>
            </div>
            
            <div className="mb-4">
              <p className="text-sm text-gray-600 mb-2">Request from:</p>
              <p className="font-medium text-gray-900">{request.company_name}</p>
              <p className="text-sm text-gray-600">{request.email}</p>
            </div>
            
            <div className="space-y-4">
              <div>
                <label className="text-sm font-medium text-gray-700 mb-2 block">Decision *</label>
                <select
                  value={decisionForm.status}
                  onChange={(e) => !isSubmittingDecision && setDecisionForm(prev => ({ ...prev, status: e.target.value }))}
                  disabled={isSubmittingDecision}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100 disabled:cursor-not-allowed"
                >
                  <option value="">Select decision</option>
                  {/* <option value="APPROVED">Approve</option> */}
                  <option value="DECLINED">Decline</option>
                </select>
              </div>
              
              <div>
                <label className="text-sm font-medium text-gray-700 mb-2 block">Note (optional)</label>
                <textarea
                  value={decisionForm.approval_note}
                  onChange={(e) => !isSubmittingDecision && setDecisionForm(prev => ({ ...prev, approval_note: e.target.value }))}
                  placeholder="Add a note about your decision..."
                  rows={3}
                  disabled={isSubmittingDecision}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none disabled:bg-gray-100 disabled:cursor-not-allowed"
                />
              </div>
            </div>
            
            <div className="flex gap-3 mt-6">
              <button
                onClick={() => !isSubmittingDecision && setShowDecisionModal(false)}
                disabled={isSubmittingDecision}
                className="flex-1 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Cancel
              </button>
              <button
                onClick={handleDecision}
                disabled={!decisionForm.status || isSubmittingDecision}
                className="flex-1 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-200"
              >
                {isSubmittingDecision ? (
                  <div className="flex items-center justify-center gap-2">
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    Submitting...
                  </div>
                ) : (
                  'Submit Decision'
                )}
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Email Modal */}
      {showEmailModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-lg max-w-md w-full p-6"
          >
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold text-gray-900">Send Email</h2>
              <button
                onClick={() => !isSendingEmail && setShowEmailModal(false)}
                disabled={isSendingEmail}
                className={`text-gray-400 hover:text-gray-600 transition-colors duration-200 ${
                  isSendingEmail ? 'cursor-not-allowed opacity-50' : ''
                }`}
              >
                <XCircle className="w-6 h-6" />
              </button>
            </div>
            
            <div className="mb-4">
              <p className="text-sm text-gray-600 mb-2">To:</p>
              <p className="font-medium text-gray-900">{request.email}</p>
              <p className="text-sm text-gray-600">{request.company_name}</p>
            </div>
            
            <div className="space-y-4">
              <div>
                <label className="text-sm font-medium text-gray-700 mb-2 block">Subject *</label>
                <input
                  type="text"
                  value={emailForm.subject}
                  onChange={(e) => !isSendingEmail && setEmailForm(prev => ({ ...prev, subject: e.target.value }))}
                  placeholder="Enter email subject..."
                  disabled={isSendingEmail}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100 disabled:cursor-not-allowed"
                />
              </div>
              
              <div>
                <label className="text-sm font-medium text-gray-700 mb-2 block">Message *</label>
                <textarea
                  value={emailForm.message}
                  onChange={(e) => !isSendingEmail && setEmailForm(prev => ({ ...prev, message: e.target.value }))}
                  placeholder="Enter your message..."
                  rows={5}
                  disabled={isSendingEmail}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none disabled:bg-gray-100 disabled:cursor-not-allowed"
                />
              </div>
            </div>
            
            <div className="flex gap-3 mt-6">
              <button
                onClick={() => !isSendingEmail && setShowEmailModal(false)}
                disabled={isSendingEmail}
                className="flex-1 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Cancel
              </button>
              <button
                onClick={handleSendEmail}
                disabled={!emailForm.subject || !emailForm.message || isSendingEmail}
                className="flex-1 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-200"
              >
                {isSendingEmail ? (
                  <div className="flex items-center justify-center gap-2">
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    Sending...
                  </div>
                ) : (
                  'Send Email'
                )}
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Create Company Modal */}
      {showCreateCompanyModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-lg max-w-6xl w-full max-h-[90vh] overflow-y-auto p-6"
          >
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold text-gray-900">Create Company from Access Request</h2>
              <button
                onClick={() => setShowCreateCompanyModal(false)}
                className="text-gray-400 hover:text-gray-600 transition-colors duration-200"
              >
                <XCircle className="w-6 h-6" />
              </button>
            </div>
            
            <div className="mb-4 p-4 bg-blue-50 rounded-lg">
              <p className="text-sm text-blue-800">
                Creating company using details from access request by <strong>{request.customer_name}</strong>
              </p>
            </div>
            
            <CompanyForm
              setCompanies={() => {}}  // Empty function since we don't need to update companies list
              setCompanyInfo={() => {}}  // Empty function since we don't need to update company info
              token={localStorage.getItem('connectx_token') || localStorage.getItem('authToken') || ''}
              connectorCatalog={[]}  // Empty array since we don't need connector catalog
              editMode={false}
              companyData={{
                name: request.company_name,
                admin_email: request.email,
                admin_full_name: request.customer_name,
                company_address: request.company_address,
                mobile_number: request.mobile_number,
                designation: request.designation
              }}
              accessRequestId={requestId}
              onSuccess={async (tenantId) => {
                setShowCreateCompanyModal(false);
                setCompanyCreated(true);
                setCreatedTenantId(tenantId);
                
                // Refresh request details to get updated tenant_id from backend
                await fetchRequestDetail();
                await fetchEmailHistory();
                
                alert('Company created and request approved successfully!');
              }}
              isSuper={true}
            />
          </motion.div>
        </div>
      )}
    </div>
  );
}
