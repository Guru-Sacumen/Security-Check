import React, { useState, useEffect } from 'react';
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
  Divider,
  Stack,
} from '@mui/material';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorIcon from '@mui/icons-material/Error';
import EditIcon from '@mui/icons-material/Edit';
import DownloadIcon from '@mui/icons-material/Download';

/**
 * Dialog for editing/updating custom guide and JSON config for a connector.
 * 
 * Props:
 *   open: boolean - Whether dialog is open
 *   connector: object - The connector being edited {id, name, type, tenant_id}
 *   currentAssets: object - Current assets if they exist {guide: {...}, json: {...}}
 *   onClose: function - Called when dialog closes
 *   onUpdate: async function - Called with (guideFile, jsonFile) to update assets
 *   isLoading: boolean - Whether submission is in progress
 */
export function EditAssetDialog({ 
  open, 
  connector, 
  currentAssets = {},
  onClose, 
  onUpdate,
  onDownloadAsset,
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

  const formatFileSize = (bytes) => {
    if (!bytes) return '0 KB';
    const kb = bytes / 1024;
    return kb < 1024 ? `${kb.toFixed(1)} KB` : `${(kb / 1024).toFixed(1)} MB`;
  };

  const validateFiles = () => {
    const newValidationErrors = [];
    const newErrors = {};

    if (guideFile) {
      if (guideFile.size > 10 * 1024 * 1024) {
        newValidationErrors.push('Guide file must be smaller than 10MB');
        newErrors.guide = true;
      }
      const validGuideExtensions = ['.md', '.txt', '.doc', '.docx', '.pdf'];
      const validGuideTypes = ['text/markdown', 'text/plain', 'application/octet-stream', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/pdf'];
      if (!validGuideTypes.includes(guideFile.type) && !validGuideExtensions.some(ext => guideFile.name.endsWith(ext))) {
        newValidationErrors.push('Guide must be .md, .txt, .doc, .docx, or .pdf file');
        newErrors.guide = true;
      }
    }

    if (jsonFile) {
      if (jsonFile.size > 10 * 1024 * 1024) {
        newValidationErrors.push('JSON file must be smaller than 10MB');
        newErrors.json = true;
      }
      try {
        const reader = new FileReader();
        reader.onload = (e) => {
          try {
            JSON.parse(e.target.result);
          } catch {
            newValidationErrors.push('JSON file is not valid JSON');
            newErrors.json = true;
          }
        };
        reader.readAsText(jsonFile);
      } catch {
        newValidationErrors.push('Could not read JSON file');
        newErrors.json = true;
      }
    }

    if (!guideFile && !jsonFile) {
      newValidationErrors.push('Select at least one file to update');
    }

    setValidationErrors(newValidationErrors);
    setErrors(newErrors);
    return newValidationErrors.length === 0;
  };

  const handleGuideSelect = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setGuideFile(file);
      setErrors(prev => ({ ...prev, guide: false }));
    }
  };

  const handleJsonSelect = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setJsonFile(file);
      setErrors(prev => ({ ...prev, json: false }));
    }
  };

  const handleUpdate = async () => {
    if (!validateFiles()) return;
    await onUpdate(guideFile, jsonFile);
    resetForm();
  };

  if (!connector) return null;

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="sm" fullWidth>
      <DialogTitle>
        <Box display="flex" alignItems="center" gap={1}>
          <EditIcon />
          Edit Connector Assets
        </Box>
      </DialogTitle>

      <DialogContent sx={{ pb: 0 }}>
        {/* Connector Info */}
        <Box sx={{ mb: 3, p: 2, bgcolor: 'background.paper', border: '1px solid #e0e0e0', borderRadius: 1 }}>
          <Typography variant="subtitle2" color="textSecondary" gutterBottom>
            Connector
          </Typography>
          <Typography variant="body1" sx={{ fontWeight: 500 }}>
            {connector.name}
          </Typography>
        </Box>

        {/* Current Assets Status */}
        {(currentAssets?.guide || currentAssets?.json) && (
          <Box sx={{ mb: 3 }}>
            <Typography variant="subtitle2" sx={{ mb: 1.5, fontWeight: 600, color: '#1976d2' }}>
              ✓ Current Assets
            </Typography>
            <Stack spacing={1}>
              {currentAssets?.guide && (
                <Paper sx={{ p: 1.5, display: 'flex', alignItems: 'center', gap: 1.5, bgcolor: '#e3f2fd', border: '1px solid #90caf9' }}>
                  <CheckCircleIcon sx={{ fontSize: 20, color: '#1976d2', flexShrink: 0 }} />
                  <Box flex={1}>
                    <Typography variant="caption" sx={{ fontWeight: 600, color: '#1976d2', display: 'block' }}>
                      Guide File
                    </Typography>
                    <Typography variant="caption" color="textSecondary" display="block" sx={{ mt: 0.3 }}>
                      {formatFileSize(currentAssets.guide.size)} • {currentAssets.guide.content_type || 'text/markdown'}
                    </Typography>
                  </Box>
                  {currentAssets?.guide?.download_url && (
                    <Button
                      size="small"
                      variant="outlined"
                      color="primary"
                      onClick={() => onDownloadAsset?.('guide', currentAssets.guide.download_url)}
                      startIcon={<DownloadIcon />}
                    >
                      Download
                    </Button>
                  )}
                </Paper>
              )}
              {currentAssets?.json && (
                <Paper sx={{ p: 1.5, display: 'flex', alignItems: 'center', gap: 1.5, bgcolor: '#e3f2fd', border: '1px solid #90caf9' }}>
                  <CheckCircleIcon sx={{ fontSize: 20, color: '#1976d2', flexShrink: 0 }} />
                  <Box flex={1}>
                    <Typography variant="caption" sx={{ fontWeight: 600, color: '#1976d2', display: 'block' }}>
                      JSON Config File
                    </Typography>
                    <Typography variant="caption" color="textSecondary" display="block" sx={{ mt: 0.3 }}>
                      {formatFileSize(currentAssets.json.size)} • {currentAssets.json.content_type || 'application/json'}
                    </Typography>
                  </Box>
                  {currentAssets?.json?.download_url && (
                    <Button
                      size="small"
                      variant="outlined"
                      color="primary"
                      onClick={() => onDownloadAsset?.('json', currentAssets.json.download_url)}
                      startIcon={<DownloadIcon />}
                    >
                      Download
                    </Button>
                  )}
                </Paper>
              )}
            </Stack>
            <Divider sx={{ my: 2 }} />
          </Box>
        )}

        {/* Validation Errors */}
        {validationErrors.length > 0 && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {validationErrors.map((err, i) => (
              <div key={i}>{err}</div>
            ))}
          </Alert>
        )}

        {/* File Upload Areas */}
        <Typography variant="subtitle2" sx={{ mb: 2, fontWeight: 600 }}>
          Update Assets (optional - upload to replace)
        </Typography>

        <Stack spacing={2}>
          {/* Guide Upload */}
          <Box
            onClick={() => document.getElementById('guide-input-edit')?.click()}
            sx={{
              p: 2,
              border: '2px dashed',
              borderColor: errors.guide ? 'error.main' : '#90caf9',
              borderRadius: 1,
              textAlign: 'center',
              cursor: 'pointer',
              bgcolor: guideFile ? '#f0f9ff' : 'background.paper',
              transition: 'all 0.2s',
              '&:hover': { borderColor: '#1976d2', bgcolor: '#f0f9ff' },
            }}
          >
            <input
              id="guide-input-edit"
              type="file"
              accept=".md,.txt,.doc,.docx,.pdf"
              onChange={handleGuideSelect}
              hidden
            />
            {guideFile ? (
              <>
                <CheckCircleIcon sx={{ fontSize: 32, color: '#4caf50', mb: 1 }} />
                <Typography variant="body2" sx={{ fontWeight: 500 }}>
                  {guideFile.name}
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  {(guideFile.size / 1024).toFixed(1)} KB
                </Typography>
              </>
            ) : (
              <>
                <CloudUploadIcon sx={{ fontSize: 32, color: '#90caf9', mb: 1 }} />
                <Typography variant="body2" sx={{ fontWeight: 500 }}>
                  Guide File
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  Click to upload or drag and drop (.md, .txt, .doc, .docx, .pdf)
                </Typography>
              </>
            )}
          </Box>

          {/* JSON Upload */}
          <Box
            onClick={() => document.getElementById('json-input-edit')?.click()}
            sx={{
              p: 2,
              border: '2px dashed',
              borderColor: errors.json ? 'error.main' : '#90caf9',
              borderRadius: 1,
              textAlign: 'center',
              cursor: 'pointer',
              bgcolor: jsonFile ? '#f0f9ff' : 'background.paper',
              transition: 'all 0.2s',
              '&:hover': { borderColor: '#1976d2', bgcolor: '#f0f9ff' },
            }}
          >
            <input
              id="json-input-edit"
              type="file"
              accept=".json"
              onChange={handleJsonSelect}
              hidden
            />
            {jsonFile ? (
              <>
                <CheckCircleIcon sx={{ fontSize: 32, color: '#4caf50', mb: 1 }} />
                <Typography variant="body2" sx={{ fontWeight: 500 }}>
                  {jsonFile.name}
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  {(jsonFile.size / 1024).toFixed(1)} KB
                </Typography>
              </>
            ) : (
              <>
                <CloudUploadIcon sx={{ fontSize: 32, color: '#90caf9', mb: 1 }} />
                <Typography variant="body2" sx={{ fontWeight: 500 }}>
                  JSON Config File
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  Click to upload or drag and drop (.json)
                </Typography>
              </>
            )}
          </Box>
        </Stack>

        {/* Info Note */}
        <Alert severity="info" sx={{ mt: 2 }}>
          <Typography variant="caption">
            Upload at least one file to update. Leave empty to keep the current asset.
          </Typography>
        </Alert>
      </DialogContent>

      <DialogActions sx={{ mt: 3 }}>
        <Button onClick={handleClose} disabled={isLoading}>
          Cancel
        </Button>
        <Button
          onClick={handleUpdate}
          variant="contained"
          color="primary"
          disabled={isLoading || (!guideFile && !jsonFile)}
          sx={{ display: 'flex', alignItems: 'center', gap: 1 }}
        >
          {isLoading && <CircularProgress size={20} />}
          {isLoading ? 'Updating...' : 'Update Assets'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
