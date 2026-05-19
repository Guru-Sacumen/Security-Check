import React, { useState } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Box,
  Paper,
  Typography,
  Alert,
  CircularProgress,
  Chip,
} from '@mui/material';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorIcon from '@mui/icons-material/Error';

/**
 * Dialog for uploading custom guide and JSON config when approving a connector request.
 * 
 * Props:
 *   open: boolean - Whether dialog is open
 *   connectorRequest: object - The connector request being approved
 *   onClose: function - Called when dialog closes
 *   onApprove: async function - Called with (guideFile, jsonFile) to approve and upload
 *   isLoading: boolean - Whether submission is in progress
 */
export function ConnectorAssetApprovalDialog({ 
  open, 
  connectorRequest, 
  onClose, 
  onApprove,
  isLoading = false 
}) {
  const [guideFile, setGuideFile] = useState(null);
  const [jsonFile, setJsonFile] = useState(null);
  const [errors, setErrors] = useState({});
  const [validationErrors, setValidationErrors] = useState([]);

  const resetForm = () => {
    setGuideFile(null);
    setJsonFile(null);
    setErrors({});
    setValidationErrors([]);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const validateFiles = async () => {
    const newErrors = [];
    const newErrorMap = {};

    if (guideFile && guideFile.size > 10 * 1024 * 1024) {
      newErrors.push('Guide file must be less than 10MB');
      newErrorMap.guide = 'File too large';
    }

    if (jsonFile && jsonFile.size > 10 * 1024 * 1024) {
      newErrors.push('JSON file must be less than 10MB');
      newErrorMap.json = 'File too large';
    }

    // Basic JSON validation
    if (jsonFile) {
      try {
        const text = await jsonFile.text();
        JSON.parse(text);
      } catch (err) {
        newErrors.push(`Invalid JSON format: ${err?.message || 'Unable to parse JSON'}`);
        newErrorMap.json = 'Invalid JSON';
      }
    }

    setValidationErrors(newErrors);
    setErrors(newErrorMap);

    return newErrors.length === 0;
  };

  const handleSubmit = async () => {
    if (!(await validateFiles())) return;

    try {
      await onApprove(guideFile, jsonFile);
      resetForm();
      onClose();
    } catch (err) {
      setValidationErrors([err.message || 'Failed to approve request']);
    }
  };

  const uploadBoxSx = {
    border: '2px dashed',
    borderRadius: 1,
    p: 2,
    textAlign: 'center',
    cursor: 'pointer',
    transition: 'all 0.2s',
    '&:hover': {
      borderColor: 'primary.main',
      bgcolor: 'action.hover',
    },
  };

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="sm" fullWidth>
      <DialogTitle>
        Approve & Configure Connector
      </DialogTitle>

      <DialogContent>
        <Box sx={{ pt: 2 }}>
          {/* Connector Info */}
          <Paper sx={{ p: 2, mb: 3, bgcolor: 'background.default' }}>
            <Typography variant="subtitle2" color="textSecondary">
              Connector
            </Typography>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1 }}>
              <Typography variant="h6">
                {connectorRequest?.connector_name}
              </Typography>
              <Chip 
                label={connectorRequest?.connector_type} 
                size="small" 
                variant="outlined"
              />
            </Box>
            <Typography variant="caption" color="textSecondary" sx={{ display: 'block', mt: 0.5 }}>
              Tenant ID: {connectorRequest?.tenant_id?.substring(0, 8) || 'N/A'}...
            </Typography>
          </Paper>

          {/* Validation Errors */}
          {validationErrors.length > 0 && (
            <Alert severity="error" sx={{ mb: 2 }}>
              <Typography variant="subtitle2">Validation Errors:</Typography>
              {validationErrors.map((err, idx) => (
                <Typography key={idx} variant="caption" display="block">
                  • {err}
                </Typography>
              ))}
            </Alert>
          )}

          {/* Guide File Upload */}
          <Box sx={{ mb: 3 }}>
            <Typography variant="subtitle2" sx={{ mb: 1, fontWeight: 600 }}>
              Guide File (optional) {errors.guide && <Chip label={errors.guide} size="small" color="error" />}
            </Typography>
            <label htmlFor="guide-input" style={{ width: '100%', display: 'block' }}>
              <Box
                sx={{
                  ...uploadBoxSx,
                  borderColor: errors.guide ? 'error.main' : 'divider',
                }}
              >
                {guideFile ? (
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1 }}>
                    <CheckCircleIcon color="success" />
                    <Box sx={{ textAlign: 'left' }}>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {guideFile.name}
                      </Typography>
                      <Typography variant="caption" color="textSecondary">
                        {(guideFile.size / 1024).toFixed(2)} KB
                      </Typography>
                    </Box>
                  </Box>
                ) : (
                  <Box>
                    <CloudUploadIcon sx={{ fontSize: 40, mb: 1, color: 'primary.main' }} />
                    <Typography variant="body2" color="textSecondary">
                      Click to upload or drag and drop
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      (.md, .txt, .html, .doc, .docx, or .pdf files supported, max 10MB)
                    </Typography>
                  </Box>
                )}
              </Box>
              <input
                id="guide-input"
                type="file"
                accept=".md,.txt,.html,.doc,.docx,.pdf,text/markdown,text/plain,text/html,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/pdf"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setGuideFile(file);
                    setErrors((prev) => ({ ...prev, guide: '' }));
                  }
                }}
                style={{ display: 'none' }}
              />
            </label>
          </Box>

          {/* JSON File Upload */}
          <Box>
            <Typography variant="subtitle2" sx={{ mb: 1, fontWeight: 600 }}>
              JSON Config (optional) {errors.json && <Chip label={errors.json} size="small" color="error" />}
            </Typography>
            <label htmlFor="json-input" style={{ width: '100%', display: 'block' }}>
              <Box
                sx={{
                  ...uploadBoxSx,
                  borderColor: errors.json ? 'error.main' : 'divider',
                }}
              >
                {jsonFile ? (
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1 }}>
                    <CheckCircleIcon color="success" />
                    <Box sx={{ textAlign: 'left' }}>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {jsonFile.name}
                      </Typography>
                      <Typography variant="caption" color="textSecondary">
                        {(jsonFile.size / 1024).toFixed(2)} KB
                      </Typography>
                    </Box>
                  </Box>
                ) : (
                  <Box>
                    <CloudUploadIcon sx={{ fontSize: 40, mb: 1, color: 'primary.main' }} />
                    <Typography variant="body2" color="textSecondary">
                      Click to upload or drag and drop
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      (.json files only, max 10MB)
                    </Typography>
                  </Box>
                )}
              </Box>
              <input
                id="json-input"
                type="file"
                accept=".json,application/json"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setJsonFile(file);
                    setErrors((prev) => ({ ...prev, json: '' }));
                  }
                }}
                style={{ display: 'none' }}
              />
            </label>
          </Box>
        </Box>
      </DialogContent>

      <DialogActions sx={{ p: 2 }}>
        <Button onClick={handleClose} disabled={isLoading}>
          Cancel
        </Button>
        <Button
          onClick={handleSubmit}
          variant="contained"
          color="success"
          disabled={isLoading}
          startIcon={isLoading ? <CircularProgress size={20} /> : undefined}
        >
          {isLoading ? 'Approving...' : 'Approve'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default ConnectorAssetApprovalDialog;
