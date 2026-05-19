import React, { useState, useMemo, useEffect } from "react";
import {
  Typography,
  Alert,
  FormHelperText
} from '@mui/material';
import { Eye, EyeOff, RefreshCw, Building2, User, Mail, Phone, Briefcase, Lock, CheckCircle, FileText, Clock, AlertTriangle, X } from 'lucide-react';
import PhoneInput from 'react-phone-number-input';
import 'react-phone-number-input/style.css';
import {
  extractErrorMessage,
  connectorMatchesFilters,
  sortConnectorsByName,
} from "../utils/adminUtils";
import CommonSnackbar from '../../../common/components/CommonSnackbar';
import adminService from '../services/adminService';
import { useTheme } from '../../../contexts/ThemeContext';
import { logError } from "../../../common/utils/errorHandler";

function CompanyForm({
  setCompanies = () => {},  // Default empty function
  setCompanyInfo = () => {}, // Default empty function
  token,
  connectorCatalog = [],
  onSuccess,
  editMode = false,
  companyData = null,
  isSuper = true,
  accessRequestId = null,
}) {
  const { theme } = useTheme();

  const [name, setName] = useState(companyData ? companyData.name : "");
  const [email, setEmail] = useState(companyData ? companyData.admin_email || companyData.email : "");
  const [fullName, setFullName] = useState(companyData ? companyData.admin_full_name || companyData.fullName : "");
  const [password, setPassword] = useState(editMode && companyData ? companyData.admin_password || companyData.password : "");
  const [companyAddress, setCompanyAddress] = useState(companyData ? companyData.company_address : "");
  const [mobileNumber, setMobileNumber] = useState(companyData ? companyData.mobile_number : "");
  const [designation, setDesignation] = useState(companyData ? companyData.designation : "");
  const [showPassword, setShowPassword] = useState(false);
  const [autoGeneratePassword, setAutoGeneratePassword] = useState(true);
  const [companyImage, setCompanyImage] = useState(null);
  const [companyImageUrl, setCompanyImageUrl] = useState(editMode && companyData ? companyData.logo_url || companyData.companyImageUrl : "");
  const [imageUploadMethod, setImageUploadMethod] = useState("upload"); // "upload" or "url"
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [prebuiltConnectorIds, setPrebuiltConnectorIds] = useState(new Set());
  const [selectedMarketConns, setSelectedMarketConns] = useState(new Set());
  const [selectedPrebuiltConns, setSelectedPrebuiltConns] = useState(new Set());
  const [connectorSearch, setConnectorSearch] = useState("");
  const [connectorTypeFilter, setConnectorTypeFilter] = useState("ALL");
  const [connectorSort, setConnectorSort] = useState("asc");
  
  // Module visibility states
  const [availableModules, setAvailableModules] = useState({});
  const [selectedModules, setSelectedModules] = useState(new Set());
  const [modulesLoading, setModulesLoading] = useState(false);
  
  // Validation states
  const [validationErrors, setValidationErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  // Restricted domain warning state
  const [domainWarning, setDomainWarning] = useState(null);
  const [showDomainWarningDialog, setShowDomainWarningDialog] = useState(false);

  // Modal styles matching the Domain Restricted modal
  const modalStyles = {
    overlay: {
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.5)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 1000,
    },
    modal: {
      background: theme === 'dark' ? '#1a1f2e' : 'white',
      borderRadius: '12px',
      padding: '32px',
      width: '100%',
      maxWidth: '400px',
      position: 'relative',
      boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
    },
    header: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: '24px',
    },
    title: {
      fontSize: '20px',
      fontWeight: '600',
      color: theme === 'dark' ? '#ffffff' : '#1f2937',
      margin: 0,
    },
    closeBtn: {
      background: 'none',
      border: 'none',
      cursor: 'pointer',
      padding: '4px',
      color: theme === 'dark' ? '#94a3b8' : '#6b7280',
      borderRadius: '4px',
    },
    message: {
      fontSize: '16px',
      color: theme === 'dark' ? '#e2e8f0' : '#374151',
      margin: '0 0 24px 0',
      lineHeight: '1.5',
    },
    highlight: {
      color: '#dc2626',
      fontWeight: '500',
    },
    actions: {
      display: 'flex',
      justifyContent: 'flex-end',
      marginTop: '32px',
    },
    understandBtn: {
      background: '#dc2626',
      border: 'none',
      borderRadius: '8px',
      color: 'white',
      fontSize: '14px',
      fontWeight: '500',
      cursor: 'pointer',
      padding: '12px 24px',
      transition: 'background-color 0.2s ease',
    },
    understandBtnHover: {
      background: '#b91c1c',
    },
  };

  // Check if form is valid
  const isFormValid = () => {
    const baseValidation = name && name.trim() && 
                           email && email.trim() && 
                           fullName && fullName.trim() &&
                           !validationErrors.name &&
                           !validationErrors.email &&
                           !validationErrors.fullName;
    
    // Password is required only in create mode or if it's been touched in edit mode
    const passwordValidation = editMode ? 
      (!touched.password || password.trim()) && !validationErrors.password :
      password && password.trim() && !validationErrors.password;
    
    if (!isSuper) {
      // For org admins, mobile number is also required
      return baseValidation && 
             passwordValidation &&
             mobileNumber && mobileNumber.trim() &&
             !validationErrors.mobileNumber;
    }
    
    return baseValidation && passwordValidation;
  };

  // Auto-generate password on component mount (only for create mode)
  useEffect(() => {
    if (!editMode) {
      generatePassword();
    }
  }, [editMode]);

  // Mark fields as touched if data is pre-populated (for access requests)
  useEffect(() => {
    if (companyData && !editMode) {
      // Mark all required fields as touched to trigger validation display
      setTouched({
        name: true,
        email: true,
        fullName: true,
        password: true
      });
      
      // Validate pre-populated fields
      if (companyData.name) validateField('name', companyData.name);
      if (companyData.admin_email || companyData.email) validateField('email', companyData.admin_email || companyData.email);
      if (companyData.admin_full_name || companyData.fullName) validateField('fullName', companyData.admin_full_name || companyData.fullName);
      
      // Validate auto-generated password
      if (password) validateField('password', password);
    }
  }, [companyData, editMode, password]);

  // Validate password when it's generated
  useEffect(() => {
    if (password && companyData && !editMode) {
      validateField('password', password);
    }
  }, [password, companyData, editMode]);

  // Fetch company details when in edit mode
  useEffect(() => {
    if (editMode && companyData && companyData.id) {
      // Fetch complete company details from backend
      fetchCompanyDetails(companyData.id);
    }
  }, [editMode, companyData]);

  // Fetch available modules
  useEffect(() => {
    if (isSuper) {
      fetchAvailableModules();
    }
  }, [isSuper]);

  const fetchCompanyDetails = async (tenantId) => {
    try {
      const details = await adminService.getCompanyDetails(tenantId);
      // Populate form with fetched data
      setName(details.name || companyData.name || "");
      
      // Explicitly set email and full name from API response
      if (details.admin_email) {
        setEmail(details.admin_email);
      } else if (companyData.admin_email || companyData.email) {
        setEmail(companyData.admin_email || companyData.email);
      }
      
      if (details.admin_full_name) {
        setFullName(details.admin_full_name);
      } else if (companyData.admin_full_name || companyData.fullName) {
        setFullName(companyData.admin_full_name || companyData.fullName);
      }
      
      setPassword(""); // Don't populate password for security
      setCompanyAddress(details.company_address || companyData.company_address || "");
      setMobileNumber(details.mobile_number || companyData.mobile_number || "");
      setDesignation(details.designation || companyData.designation || "");
      setCompanyImageUrl(details.logo_url || companyData.logo_url || companyData.companyImageUrl || "");
      
      // If there are connectors associated with this tenant, populate them
      if (details.connectors && Array.isArray(details.connectors)) {
        const connectorIds = new Set(details.connectors.map(c => c.id));
        setPrebuiltConnectorIds(connectorIds);
      }
      
      // Set selected modules if available (will be filtered for disabled modules later)
      if (details.visible_modules && Array.isArray(details.visible_modules)) {
        setSelectedModules(new Set(details.visible_modules));
      }
      
    } catch (error) {
      logError('CompanyForm.fetchcompanydetails', error);
    }
  };

  const fetchAvailableModules = async () => {
    if (!isSuper) return;
    
    setModulesLoading(true);
    try {
      const response = await adminService.getAvailableModules();
      setAvailableModules(response.modules || {});
      
      // Set default selected modules for new companies (exclude disabled modules)
      if (!editMode && response.default_modules) {
        const enabledModules = response.default_modules.filter(moduleId => 
          !response.modules[moduleId]?.disabled
        );
        setSelectedModules(new Set(enabledModules));
      }
    } catch (error) {
      logError('CompanyForm.fetchAvailableModules', error);
      // Fallback to default modules if API fails
      const defaultModules = ['pre-built', 'lab-validation', 'agentic-monitor', 'automated-testing', 'sacunxt', 'support'];
      setAvailableModules(
        defaultModules.reduce((acc, module) => {
          acc[module] = { 
            name: module.charAt(0).toUpperCase() + module.slice(1).replace('-', ' ')
          };
          return acc;
        }, {})
      );
      if (!editMode) {
        // In fallback case, select all default modules since we don't have disabled info
        setSelectedModules(new Set(defaultModules));
      }
    } finally {
      setModulesLoading(false);
    }
  };

  // Filter out disabled modules from selected modules
  useEffect(() => {
    if (Object.keys(availableModules).length > 0) {
      setSelectedModules(prev => {
        const filteredModules = Array.from(prev).filter(moduleId => 
          !availableModules[moduleId]?.disabled
        );
        return new Set(filteredModules);
      });
    }
  }, [availableModules]);

  // Validation functions
  const validateField = (name, value) => {
    const errors = { ...validationErrors };
    
    switch (name) {
      case 'name':
        if (!value || !value.trim()) {
          errors.name = 'Company name is required';
        } else if (value.length < 2) {
          errors.name = 'Company name must be at least 2 characters';
        } else if (value.length > 100) {
          errors.name = 'Company name must be less than 100 characters';
        } else {
          delete errors.name;
        }
        break;
        
      case 'email':
        if (!value || !value.trim()) {
          errors.email = 'Email is required';
        } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
          errors.email = 'Please enter a valid email address';
        } else {
          delete errors.email;
        }
        break;
        
      case 'fullName':
        if (!value || !value.trim()) {
          errors.fullName = 'Full name is required';
        } else if (value.length < 2) {
          errors.fullName = 'Full name must be at least 2 characters';
        } else if (value.length > 100) {
          errors.fullName = 'Full name must be less than 100 characters';
        } else {
          delete errors.fullName;
        }
        break;
        
      case 'password':
        if (!editMode && (!value || !value.trim())) {
          errors.password = 'Password is required';
        } else if (value && value.trim() && value.length < 8) {
          errors.password = 'Password must be at least 8 characters';
        } else if (value && value.trim() && !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/.test(value)) {
          errors.password = 'Password must contain uppercase, lowercase, number, and special character';
        } else {
          delete errors.password;
        }
        break;
        
      case 'companyAddress':
        if (value && value.length > 1000) {
          errors.companyAddress = 'Company address must be less than 1000 characters';
        } else {
          delete errors.companyAddress;
        }
        break;
        
      case 'mobileNumber':
        if (!isSuper && (!value || !value.trim())) {
          errors.mobileNumber = 'Mobile number is required';
        } else if (value && !/^\+[\d\s\-\(\)]+$/.test(value)) {
          errors.mobileNumber = 'Please enter a valid mobile number';
        } else if (value && value.length < 10) {
          errors.mobileNumber = 'Mobile number must be at least 10 digits';
        } else if (value && value.length > 20) {
          errors.mobileNumber = 'Mobile number must be less than 20 characters';
        } else {
          delete errors.mobileNumber;
        }
        break;
        
      case 'designation':
        if (value && value.length > 255) {
          errors.designation = 'Designation must be less than 255 characters';
        } else {
          delete errors.designation;
        }
        break;
        
      default:
        break;
    }
    
    setValidationErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleFieldChange = (fieldName, value) => {
    // Clear validation error for this field when user starts typing
    if (validationErrors[fieldName]) {
      setValidationErrors(prev => ({
        ...prev,
        [fieldName]: ''
      }));
    }
    
    // Update field value
    switch (fieldName) {
      case 'name':
        setName(value);
        break;
      case 'email':
        setEmail(value);
        break;
      case 'fullName':
        setFullName(value);
        break;
      case 'password':
        setPassword(value);
        break;
      case 'companyAddress':
        setCompanyAddress(value);
        break;
      case 'mobileNumber':
        setMobileNumber(value);
        break;
      case 'designation':
        setDesignation(value);
        break;
      default:
        break;
    }
    
    // Validate field if it has been touched
    if (touched[fieldName]) {
      validateField(fieldName, value);
    }
  };

  const handleFieldBlur = (fieldName) => {
    setTouched({ ...touched, [fieldName]: true });
    const fieldValue = fieldName === 'name' ? name : 
                      fieldName === 'email' ? email : 
                      fieldName === 'fullName' ? fullName : 
                      fieldName === 'password' ? password :
                      fieldName === 'companyAddress' ? companyAddress :
                      fieldName === 'mobileNumber' ? mobileNumber :
                      fieldName === 'designation' ? designation : '';
    validateField(fieldName, fieldValue);
  };

  const handleImageUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      // Validate file type
      if (!file.type.startsWith('image/')) {
        setError('Please select an image file (JPG, PNG, GIF, etc.)');
        return;
      }
      
      // Validate file size (max 5MB)
      if (file.size > 5 * 1024 * 1024) {
        setError('Image size should be less than 5MB');
        return;
      }
      
      setCompanyImage(file);
      setCompanyImageUrl(""); // Clear URL when file is uploaded
      setError(""); // Clear any previous errors
    }
  };

  const handleImageUrlChange = (url) => {
    setCompanyImageUrl(url);
    setCompanyImage(null); // Clear file when URL is entered
    setError(""); // Clear any previous errors
  };

  const getImagePreview = () => {
    if (companyImage) {
      return URL.createObjectURL(companyImage);
    }
    if (companyImageUrl) {
      return companyImageUrl;
    }
    return null;
  };

  const clearImage = () => {
    setCompanyImage(null);
    setCompanyImageUrl("");
    setError("");
  };

  const validateForm = () => {
    const fields = ['name', 'email', 'fullName'];
    const values = { name, email, fullName };
    let isValid = true;
    
    fields.forEach(field => {
      if (!validateField(field, values[field])) {
        isValid = false;
      }
    });

    // Validate password only in create mode or if it's been provided in edit mode
    if (!editMode || password.trim()) {
      if (!validateField('password', password)) {
        isValid = false;
      }
    }

    // For org admins, also validate mobile number
    if (!isSuper) {
      if (!validateField('mobileNumber', mobileNumber)) {
        isValid = false;
      }
    }
    
    return isValid;
  };
  const generatePassword = () => {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*";
    let password = "";
    // Ensure at least one of each required character type
    password += "ABCDEFGHIJKLMNOPQRSTUVWXYZ"[Math.floor(Math.random() * 26)];
    password += "abcdefghijklmnopqrstuvwxyz"[Math.floor(Math.random() * 26)];
    password += "0123456789"[Math.floor(Math.random() * 10)];
    password += "!@#$%^&*"[Math.floor(Math.random() * 8)];
    
    // Fill the rest
    for (let i = 4; i < 10; i++) {
      password += chars[Math.floor(Math.random() * chars.length)];
    }
    
    // Shuffle the password
    password = password.split('').sort(() => Math.random() - 0.5).join('');
    setPassword(password);
  };

  const prebuiltCatalog = useMemo(
    () =>
      connectorCatalog.filter((connector) =>
        prebuiltConnectorIds.has(connector.id),
      ),
    [connectorCatalog, prebuiltConnectorIds],
  );
  const marketplaceCatalog = useMemo(
    () =>
      connectorCatalog.filter(
        (connector) => !prebuiltConnectorIds.has(connector.id),
      ),
    [connectorCatalog, prebuiltConnectorIds],
  );
  const connectorTypeOptions = useMemo(() => {
    const options = new Set(
      connectorCatalog.map((connector) => connector.type || "Unknown"),
    );
    return ["ALL", ...Array.from(options).sort((a, b) => String(a || '').localeCompare(String(b || '')))];
  }, [connectorCatalog]);
  const filteredPrebuiltCatalog = useMemo(
    () =>
      sortConnectorsByName(
        prebuiltCatalog.filter((connector) =>
          connectorMatchesFilters(
            connector,
            connectorSearch,
            connectorTypeFilter,
          ),
        ),
        connectorSort,
      ),
    [prebuiltCatalog, connectorSearch, connectorTypeFilter, connectorSort],
  );
  const filteredMarketplaceCatalog = useMemo(
    () =>
      sortConnectorsByName(
        marketplaceCatalog.filter((connector) =>
          connectorMatchesFilters(
            connector,
            connectorSearch,
            connectorTypeFilter,
          ),
        ),
        connectorSort,
      ),
    [marketplaceCatalog, connectorSearch, connectorTypeFilter, connectorSort],
  );

  function toggleMarketSelection(id) {
    setSelectedMarketConns((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function togglePrebuiltSelection(id) {
    setSelectedPrebuiltConns((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function purchaseSelected() {
    setPrebuiltConnectorIds((prev) => {
      const next = new Set(prev);
      selectedMarketConns.forEach((id) => next.add(id));
      return next;
    });
    setSelectedMarketConns(new Set());
  }

  function moveSelectedToMarketplace() {
    setPrebuiltConnectorIds((prev) => {
      const next = new Set(prev);
      selectedPrebuiltConns.forEach((id) => next.delete(id));
      return next;
    });
    setSelectedPrebuiltConns(new Set());
  }

  function selectAllFilteredMarketplace() {
    setSelectedMarketConns((prev) => {
      const next = new Set(prev);
      filteredMarketplaceCatalog.forEach((connector) => next.add(connector.id));
      return next;
    });
  }

  function clearMarketplaceSelection() {
    setSelectedMarketConns(new Set());
  }

  function selectAllFilteredPrebuilt() {
    setSelectedPrebuiltConns((prev) => {
      const next = new Set(prev);
      filteredPrebuiltCatalog.forEach((connector) => next.add(connector.id));
      return next;
    });
  }

  function clearPrebuiltSelection() {
    setSelectedPrebuiltConns(new Set());
  }

  const handleModuleToggle = (moduleId) => {
    setSelectedModules(prev => {
      const next = new Set(prev);
      if (next.has(moduleId)) {
        next.delete(moduleId);
      } else {
        next.add(moduleId);
      }
      return next;
    });
  };

  const handleSelectAllModules = () => {
    const enabledModules = Object.keys(availableModules).filter(moduleId => 
      !availableModules[moduleId]?.disabled
    );
    setSelectedModules(new Set(enabledModules));
  };

  const handleClearAllModules = () => {
    setSelectedModules(new Set());
  };

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSuccessMessage("");

    // Validate all fields
    if (!validateForm()) {
      setError("Please fix the validation errors before submitting.");
      return;
    }

    // Check domain restriction before attempting to create company
    const isDomainRestricted = await checkDomainRestriction(email);
    if (isDomainRestricted) {
      const domain = email.split('@')[1]?.toLowerCase();
      setDomainWarning({
        domain: domain,
        message: `Email domain '${domain}' is restricted. Please use your corporate email address.`
      });
      setShowDomainWarningDialog(true);
      return; // Don't proceed with API call
    }

    setIsSubmitting(true);

    try {
      const body = {
        name: name.trim(),
        admin_email: email.trim(),
        admin_full_name: fullName.trim(),
        company_address: companyAddress.trim() || null,
        mobile_number: mobileNumber.trim() || null,
        designation: designation.trim() || null,
        connectors: Array.from(prebuiltConnectorIds),
        visible_modules: Array.from(selectedModules).filter(moduleId => 
          !availableModules[moduleId]?.disabled
        ),
      };

      // Only include password in create mode or if it's provided
      if (!editMode || password.trim()) {
        body.admin_password = password;
      }

      let data;
      if (editMode) {
        // Update existing company
        data = await adminService.updateCompany(companyData.id, body);
        setSuccessMessage("Company updated successfully!");
        
        // Update the specific company in the companies array
        setCompanies((prevCompanies) => {
          if (Array.isArray(prevCompanies)) {
            return prevCompanies.map((company) =>
              company.id === companyData.id 
                ? { ...company, name: name.trim(), ...data } 
                : company
            );
          }
          return prevCompanies;
        });

        // Also update the companyInfo state if it exists
        setCompanyInfo((prevCompanyInfo) => {
          if (prevCompanyInfo && prevCompanyInfo.id === companyData.id) {
            return { ...prevCompanyInfo, name: name.trim(), ...data };
          }
          return prevCompanyInfo;
        });
        
        // Refresh the current company details to show updated data in the form
        await fetchCompanyDetails(companyData.id);
      } else {
        // Create new company
        data = await adminService.createCompany(body, accessRequestId);
        const comps = await adminService.getCompanies(isSuper);
        setCompanies(comps);
        
        // Show success message with generated password
        const displayPassword = data.generated_password || password;
        setSuccessMessage(
          accessRequestId 
            ? `Company approved and created successfully! Admin password: ${displayPassword}`
            : `Company created successfully! Admin password: ${displayPassword}`
        );
        
        // Reset form after creation
        resetForm();
      }
      
      if (onSuccess) {
        onSuccess(data.tenant_id || companyData.id);
      }
    } catch (err) {
      logError('CompanyForm.handleSubmit', err);
      // Handle domain restriction error specifically
      if (err.response?.data?.error === 'domain_restricted') {
        const errorData = err.response.data;
        setDomainWarning({
          domain: errorData.domain,
          message: errorData.message
        });
        setShowDomainWarningDialog(true);
      } else {
        const errorMessage = extractErrorMessage(err) || `Unable to ${editMode ? 'update' : 'create'} company.`;
        setError(typeof errorMessage === 'string' ? errorMessage : 'An error occurred');
        // Clear validation errors to allow button re-enabling after error is shown
        setValidationErrors({});
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  const resetForm = () => {
    setName("");
    setEmail("");
    setFullName("");
    generatePassword(); // Generate new password for next use
    setCompanyAddress("");
    setMobileNumber("");
    setDesignation("");
    setCompanyImage(null);
    setCompanyImageUrl("");
    setImageUploadMethod("upload");
    setAutoGeneratePassword(true); // Reset to auto-generate
    setPrebuiltConnectorIds(new Set());
    setSelectedMarketConns(new Set());
    setSelectedPrebuiltConns(new Set());
    setConnectorSearch("");
    setConnectorTypeFilter("ALL");
    setConnectorSort("asc");
    
    // Reset module visibility to default
    if (availableModules && Object.keys(availableModules).length > 0) {
      setSelectedModules(new Set(Object.keys(availableModules)));
    }
    
    setValidationErrors({});
    setTouched({});
    setDomainWarning(null);
    setShowDomainWarningDialog(false);
  };

  const handleDomainWarningConfirm = () => {
    // User acknowledged the warning - close dialog and don't proceed with creation
    setShowDomainWarningDialog(false);
    setDomainWarning(null);
    setIsSubmitting(false);
    setError(`Email domain '${domainWarning?.domain}' is restricted. Please use your corporate email address.`);
  };

  const handleDomainWarningCancel = () => {
    // User chose to cancel the company creation
    setShowDomainWarningDialog(false);
    setDomainWarning(null);
    setIsSubmitting(false);
  };

  // Check domain restriction before attempting to create company
  const checkDomainRestriction = async (email) => {
    try {
      // Extract domain from email
      const domain = email.split('@')[1]?.toLowerCase();
      if (!domain) return false;
      
      // Check if domain is restricted by calling the API endpoint
      const response = await adminService.checkDomainRestriction(email);
      return response.is_restricted;
    } catch (error) {
      logError('CompanyForm.domainrestriction', error);
      // If API call fails, fall back to basic client-side check
      const domain = email.split('@')[1]?.toLowerCase();
      const restrictedDomains = ['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com'];
      return restrictedDomains.includes(domain);
    }
  };

  return (
    <div style={{ padding: '0' }}>
      <CommonSnackbar 
        open={!!error} 
        message={typeof error === 'string' ? error : 'An error occurred'} 
        severity="error"
        onClose={() => setError('')}
      />

      {successMessage && (
        <Alert 
          severity="success" 
          sx={{ 
            mb: 3,
            borderRadius: '12px',
            '& .MuiAlert-message': {
              fontWeight: 500
            }
          }}
          onClose={() => setSuccessMessage('')}
        >
          {typeof successMessage === 'string' ? successMessage : 'Success'}
        </Alert>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Company Name */}
          <div>
            <label className="text-sm font-medium text-gray-500 block mb-2">Company Name *</label>
            <input
              type="text"
              placeholder="Enter company name"
              value={name}
              onChange={(e) => handleFieldChange('name', e.target.value)}
              onBlur={() => handleFieldBlur('name')}
              className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                touched.name && validationErrors.name ? 'border-red-500' : 'border-gray-300'
              }`}
            />
            {touched.name && validationErrors.name && (
              <p className="text-red-500 text-xs mt-1">{validationErrors.name}</p>
            )}
          </div>

          {/* Admin Full Name */}
          <div>
            <label className="text-sm font-medium text-gray-500 block mb-2">Admin Full Name *</label>
            <input
              type="text"
              placeholder="Enter admin full name"
              value={fullName}
              onChange={(e) => handleFieldChange('fullName', e.target.value)}
              onBlur={() => handleFieldBlur('fullName')}
              className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                touched.fullName && validationErrors.fullName ? 'border-red-500' : 'border-gray-300'
              }`}
            />
            {touched.fullName && validationErrors.fullName && (
              <p className="text-red-500 text-xs mt-1">{validationErrors.fullName}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Email Address */}
          <div>
            <label className="text-sm font-medium text-gray-500 block mb-2">Email Address *</label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-500" />
              <input
                type="email"
                placeholder="Enter admin email"
                value={email}
                onChange={(e) => handleFieldChange('email', e.target.value)}
                onBlur={() => handleFieldBlur('email')}
                disabled={!isSuper}
                className={`w-full pl-10 pr-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                  touched.email && validationErrors.email ? 'border-red-500' : 'border-gray-300'
                } ${!isSuper ? 'bg-gray-100 cursor-not-allowed' : ''}`}
              />
            </div>
            {touched.email && validationErrors.email && (
              <p className="text-red-500 text-xs mt-1">{validationErrors.email}</p>
            )}
            {!isSuper && (
              <p className="text-xs text-gray-500 mt-1">Email address cannot be modified</p>
            )}
          </div>

          {/* Mobile Number */}
          <div>
            <label className="text-sm font-medium text-gray-500 block mb-2">
              Mobile Number {!isSuper && '*'}
            </label>
            <div className="relative">
              <PhoneInput
                international
                defaultCountry="US"
                placeholder={!isSuper ? "Enter mobile number" : "Enter mobile number (optional)"}
                value={mobileNumber}
                onChange={(value) => handleFieldChange('mobileNumber', value || '')}
                onBlur={() => handleFieldBlur('mobileNumber')}
                className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                  touched.mobileNumber && validationErrors.mobileNumber ? 'border-red-500' : 'border-gray-300'
                }`}
                numberInputProps={{
                  className: 'w-full border-none bg-transparent outline-none',
                  style: { border: 'none', background: 'transparent', outline: 'none' }
                }}
              />
            </div>
            {touched.mobileNumber && validationErrors.mobileNumber && (
              <p className="text-red-500 text-xs mt-1">{validationErrors.mobileNumber}</p>
            )}
          </div>
        </div>

        {/* Company Address - Full Width */}
        <div>
          <label className="text-sm font-medium text-gray-500 block mb-2">Company Address</label>
          <textarea
            placeholder="Enter company address (optional)"
            value={companyAddress}
            onChange={(e) => handleFieldChange('companyAddress', e.target.value)}
            onBlur={() => handleFieldBlur('companyAddress')}
            rows={2}
            className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none ${
              touched.companyAddress && validationErrors.companyAddress ? 'border-red-500' : 'border-gray-300'
            }`}
          />
          {touched.companyAddress && validationErrors.companyAddress && (
            <p className="text-red-500 text-xs mt-1">{validationErrors.companyAddress}</p>
          )}
        </div>

        {/* Designation - Full Width */}
        <div>
          <label className="text-sm font-medium text-gray-500 block mb-2">Designation</label>
          <input
            type="text"
            placeholder="Enter job title/position (optional)"
            value={designation}
            onChange={(e) => handleFieldChange('designation', e.target.value)}
            onBlur={() => handleFieldBlur('designation')}
            className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
              touched.designation && validationErrors.designation ? 'border-red-500' : 'border-gray-300'
            }`}
          />
          {touched.designation && validationErrors.designation && (
            <p className="text-red-500 text-xs mt-1">{validationErrors.designation}</p>
          )}
        </div>

        {/* Module Visibility - Only for Super Admin */}
        {isSuper && (
          <div className="pt-4 border-t border-gray-200">
            <div className="flex items-center justify-between mb-4">
              <label className="text-sm font-medium text-gray-500 block">Available Modules</label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSelectAllModules}
                  className="text-xs text-blue-600 hover:text-blue-700 font-medium"
                >
                  Select All
                </button>
                <span className="text-gray-300">|</span>
                <button
                  type="button"
                  onClick={handleClearAllModules}
                  className="text-xs text-blue-600 hover:text-blue-700 font-medium"
                >
                  Clear All
                </button>
              </div>
            </div>
            
            {modulesLoading ? (
              <div className="flex items-center justify-center py-6">
                <div className="w-4 h-4 border-2 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                <span className="ml-2 text-sm text-gray-500">Loading modules...</span>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {Object.entries(availableModules).map(([moduleId, moduleInfo]) => {
                  const isDisabled = moduleInfo.disabled || false;
                  return (
                    <label 
                      key={moduleId} 
                      className={`flex items-center p-2 border rounded transition-colors ${
                        isDisabled 
                          ? 'border-gray-300 bg-amber-50 cursor-not-allowed opacity-70' 
                          : 'border-gray-200 hover:bg-gray-50 cursor-pointer'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selectedModules.has(moduleId)}
                        onChange={() => !isDisabled && handleModuleToggle(moduleId)}
                        disabled={isDisabled}
                        className={`w-4 h-4 rounded focus:ring-blue-500 flex-shrink-0 ${
                          isDisabled 
                            ? 'text-gray-600 border-gray-400 cursor-not-allowed' 
                            : 'text-blue-600 border-gray-300'
                        }`}
                      />
                      <span className={`ml-2 text-xs font-medium ${
                        isDisabled ? 'text-gray-700' : 'text-gray-900'
                      }`}>
                        {moduleInfo.name}
                        {isDisabled && (
                          <span className="ml-1 text-xs text-gray-600">(Disabled)</span>
                        )}
                      </span>
                    </label>
                  );
                })}
                
                {Object.keys(availableModules).length === 0 && (
                  <div className="text-center py-4 text-gray-500 col-span-3">
                    <span className="text-xs">No modules available</span>
                  </div>
                )}
              </div>
            )}
            
            <p className="text-xs text-gray-500 mt-2">
              Select which modules should be visible to users of this organization. 
              By default, all modules are selected.
            </p>
          </div>
        )}

        {/* Admin Password - Full Width at the End - Only for Super Admin */}
        {isSuper && (
          <div className="pt-4 border-t border-gray-200">
            <div className="flex items-center justify-between mb-2">
              <label className="text-sm font-medium text-gray-500">
                Admin Password {editMode && '(optional - leave blank to keep current)'} *
              </label>
              {!editMode && (
                <div className="flex items-center">
                  <span className="text-sm text-gray-700 mr-2">Auto-generate</span>
                  <label htmlFor="password-toggle" className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      id="password-toggle"
                      className="sr-only peer"
                      checked={!autoGeneratePassword}
                      onChange={() => setAutoGeneratePassword(!autoGeneratePassword)}
                    />
                    <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer dark:bg-gray-600 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all dark:border-gray-500 peer-checked:bg-blue-600"></div>
                    <span className="ml-2 text-sm text-gray-700">Manual</span>
                  </label>
                </div>
              )}
            </div>

            {editMode ? (
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-blue-500" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder={password ? "Current password" : "Enter new password (optional)"}
                  value={password}
                  onChange={(e) => handleFieldChange('password', e.target.value)}
                  onBlur={() => handleFieldBlur('password')}
                  className={`w-full pl-10 pr-10 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                    touched.password && validationErrors.password ? 'border-red-500' : 'border-gray-300'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2 top-1/2 transform -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600 transition-colors duration-200"
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            ) : autoGeneratePassword ? (
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-blue-500" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Auto-generated secure password"
                  value={password}
                  readOnly
                  className="w-full pl-10 pr-20 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 border-gray-300 bg-gray-50 cursor-not-allowed"
                />
                <div className="absolute right-2 top-1/2 transform -translate-y-1/2 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={generatePassword}
                    className="p-1 text-gray-400 hover:text-gray-600 transition-colors duration-200"
                    title="Regenerate password"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="p-1 text-gray-400 hover:text-gray-600 transition-colors duration-200"
                    title={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            ) : (
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-blue-500" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter admin password"
                  value={password}
                  onChange={(e) => handleFieldChange('password', e.target.value)}
                  onBlur={() => handleFieldBlur('password')}
                  className={`w-full pl-10 pr-10 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                    touched.password && validationErrors.password ? 'border-red-500' : 'border-gray-300'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2 top-1/2 transform -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600 transition-colors duration-200"
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            )}
            
            {touched.password && validationErrors.password && (
              <p className="text-red-500 text-xs mt-1">{validationErrors.password}</p>
            )}
            
            {!editMode && autoGeneratePassword ? (
              <div className="flex items-center gap-2 mt-2">
                <CheckCircle className="w-4 h-4 text-green-500" />
                <span className="text-xs text-green-600 font-medium">Auto-generated secure password</span>
              </div>
            ) : editMode ? (
              <p className="text-xs text-gray-500 mt-1">Leave blank to keep current password. If provided, must contain uppercase, lowercase, number, and special character</p>
            ) : (
              <p className="text-xs text-gray-500 mt-1">Password must contain uppercase, lowercase, number, and special character</p>
            )}
          </div>
        )}

        {/* Submit Button */}
        <div className="flex justify-end">
          <button 
            type="submit" 
            disabled={!isFormValid() || isSubmitting}
            className={`px-6 py-2 rounded-lg font-medium transition-all duration-200 ${
              !isFormValid() || isSubmitting
                ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                : 'bg-blue-600 text-white hover:bg-blue-700'
            }`}
          >
            {isSubmitting ? (
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                {editMode ? 'Updating...' : (accessRequestId ? 'Approving and Creating...' : 'Creating...')}
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4" />
                {editMode ? 'Update Company' : (accessRequestId ? 'Approve and Create Company' : 'Create Company')}
              </div>
            )}
          </button>
        </div>
      </form>

      {/* Restricted Domain Warning Modal - Matching Domain Restricted design */}
      {showDomainWarningDialog && (
        <div style={modalStyles.overlay} onClick={handleDomainWarningCancel}>
          <div style={modalStyles.modal} onClick={(e) => e.stopPropagation()}>
            <div style={modalStyles.header}>
              <h2 style={modalStyles.title}>Domain Restricted</h2>
              <button style={modalStyles.closeBtn} onClick={handleDomainWarningCancel}>
                <X size={20} />
              </button>
            </div>

            <p style={modalStyles.message}>
              Email domain <span style={modalStyles.highlight}>'{domainWarning?.domain}'</span> is restricted. Please use your corporate email address.
            </p>

            <div style={modalStyles.actions}>
              <button 
                style={modalStyles.understandBtn}
                onClick={handleDomainWarningConfirm}
                onMouseEnter={(e) => e.target.style.background = modalStyles.understandBtnHover.background}
                onMouseLeave={(e) => e.target.style.background = modalStyles.understandBtn.background}
              >
                I Understand
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default CompanyForm;
