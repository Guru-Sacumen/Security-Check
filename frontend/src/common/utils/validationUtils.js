// utils/validationUtils.js - Comprehensive validation utilities for ConnectX frontend

/**
 * Email validation regex
 */
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Company name validation - allows letters, numbers, spaces, and common business symbols
 */
const COMPANY_NAME_REGEX = /^[a-zA-Z0-9\s\.\,\-\&\(\)]+$/;

/**
 * Person name validation - allows letters, spaces, hyphens, and apostrophes
 */
const PERSON_NAME_REGEX = /^[a-zA-Z\s\-\']+$/;

/**
 * Checks if a phone number is valid using a comprehensive validation
 * This will work with react-phone-number-input's validation
 */
export const isValidPhoneNumber = (phoneNumber) => {
  // Required field validation
  if (!phoneNumber) return false; // Now required
  
  // Remove all non-digit characters for basic validation
  const digits = phoneNumber.replace(/\D/g, '');
  
  // Must have at least 10 digits for a valid phone number
  return digits.length >= 10 && digits.length <= 15;
};

/**
 * Validation rules matching backend schema requirements
 */
export const VALIDATION_RULES = {
  company_name: {
    required: true,
    minLength: 2,
    maxLength: 255,
    pattern: COMPANY_NAME_REGEX,
    message: {
      required: 'Company name is required',
      minLength: 'Company name must be at least 2 characters long',
      maxLength: 'Company name cannot exceed 255 characters',
      pattern: 'Company name can only contain letters, numbers, spaces, and basic punctuation'
    }
  },
  customer_name: {
    required: true,
    minLength: 2,
    maxLength: 255,
    pattern: PERSON_NAME_REGEX,
    message: {
      required: 'Customer name is required',
      minLength: 'Customer name must be at least 2 characters long',
      maxLength: 'Customer name cannot exceed 255 characters',
      pattern: 'Customer name can only contain letters, spaces, hyphens, and apostrophes'
    }
  },
  email: {
    required: true,
    pattern: EMAIL_REGEX,
    message: {
      required: 'Email address is required',
      pattern: 'Please enter a valid email address'
    }
  },
  mobile_number: {
    required: true,
    maxLength: 20,
    validator: isValidPhoneNumber,
    message: {
      required: 'Mobile number is required',
      maxLength: 'Mobile number cannot exceed 20 characters',
      invalid: 'Please enter a valid mobile number'
    }
  },
  company_address: {
    required: false,
    maxLength: 1000,
    message: {
      maxLength: 'Company address cannot exceed 1000 characters'
    }
  },
  designation: {
    required: false,
    maxLength: 255,
    message: {
      maxLength: 'Designation cannot exceed 255 characters'
    }
  },
  description: {
    required: true,
    minLength: 10,
    maxLength: 2000,
    message: {
      required: 'Request description is required',
      minLength: 'Description must be at least 10 characters long',
      maxLength: 'Description cannot exceed 2000 characters'
    }
  }
};

/**
 * Validates a single field value against its rules
 * @param {string} fieldName - The name of the field
 * @param {string} value - The field value to validate
 * @param {Object} customRules - Optional custom validation rules
 * @returns {string|null} - Error message or null if valid
 */
export const validateField = (fieldName, value, customRules = null) => {
  const rules = customRules || VALIDATION_RULES[fieldName];
  if (!rules) {
    return null;
  }

  // Handle empty values
  if (!value || (typeof value === 'string' && !value.trim())) {
    if (rules.required) {
      return rules.message.required;
    }
    return null; // Optional field can be empty
  }

  const trimmedValue = typeof value === 'string' ? value.trim() : value;

  // Length validations
  if (rules.minLength && trimmedValue.length < rules.minLength) {
    return rules.message.minLength;
  }

  if (rules.maxLength && trimmedValue.length > rules.maxLength) {
    return rules.message.maxLength;
  }

  // Custom validator for phone numbers
  if (rules.validator && typeof rules.validator === 'function') {
    if (!rules.validator(trimmedValue)) {
      return rules.message.pattern || 'Invalid format';
    }
  }
  
  // Pattern validation (fallback for non-validator fields)
  if (rules.pattern && !rules.pattern.test(trimmedValue)) {
    return rules.message.pattern;
  }

  return null; // Field is valid
};

/**
 * Validates an entire form object against all validation rules
 * @param {Object} formData - The form data object
 * @param {Object} customRules - Optional custom validation rules
 * @returns {Object} - Object containing validation errors
 */
export const validateForm = (formData, customRules = null) => {
  const errors = {};
  const rules = customRules || VALIDATION_RULES;

  Object.keys(rules).forEach(fieldName => {
    const error = validateField(fieldName, formData[fieldName], rules[fieldName]);
    if (error) {
      errors[fieldName] = error;
    }
  });

  return errors;
};

/**
 * Real-time validation for form fields (triggers on change/blur)
 * @param {string} fieldName - The name of the field
 * @param {string} value - The current field value
 * @param {Object} currentErrors - Current error state
 * @param {Function} setErrors - Function to update error state
 */
export const validateFieldInRealTime = (fieldName, value, currentErrors, setErrors) => {
  const error = validateField(fieldName, value);
  
  setErrors(prev => {
    const newErrors = { ...prev };
    
    if (error) {
      newErrors[fieldName] = error;
    } else {
      // Clear the error for this field if it's now valid
      delete newErrors[fieldName];
    }
    
    return newErrors;
  });
};

/**
 * Checks if a form has any validation errors
 * @param {Object} errors - The errors object
 * @returns {boolean} - True if form is valid (no errors)
 */
export const isFormValid = (errors) => {
  return Object.keys(errors).length === 0;
};

/**
 * Sanitizes input by trimming whitespace and removing excessive spaces
 * @param {string} value - The value to sanitize
 * @returns {string} - The sanitized value
 */
export const sanitizeInput = (value) => {
  if (typeof value !== 'string') return value;
  
  return value
    .trim()
    .replace(/\s+/g, ' '); // Replace multiple spaces with single space
};

/**
 * Formats phone number for display (basic formatting)
 * This function is deprecated - use react-phone-number-input instead
 * @param {string} phoneNumber - The phone number to format
 * @returns {string} - Formatted phone number
 */
export const formatPhoneNumber = (phoneNumber) => {
  if (!phoneNumber) return '';
  
  // Remove all non-digit characters
  const digits = phoneNumber.replace(/\D/g, '');
  
  // Basic formatting for US numbers (can be extended for international)
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  } else if (digits.length === 11 && digits[0] === '1') {
    return `+1 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  
  // Return original if it doesn't match expected patterns
  return phoneNumber;
};

/**
 * Validates phone number specifically for react-phone-number-input integration
 * @param {string} phoneNumber - The phone number from the component
 * @returns {boolean} - Whether the phone number is valid
 */
export const validatePhoneNumber = (phoneNumber) => {
  // Empty is valid (optional field)
  if (!phoneNumber) return true;
  
  // Use the comprehensive validator
  return isValidPhoneNumber(phoneNumber);
};

/**
 * Enhanced validation specifically for access request form
 * @param {Object} formData - The access request form data
 * @returns {Object} - Validation errors and additional metadata
 */
export const validateAccessRequest = (formData) => {
  const errors = validateForm(formData);
  
  return {
    errors,
    isValid: isFormValid(errors),
    fieldCount: Object.keys(formData).length,
    completedFields: Object.keys(formData).filter(key => formData[key] && formData[key].trim()).length
  };
};
