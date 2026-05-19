import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  TextField,
  FormControl,
  FormLabel,
  RadioGroup,
  FormControlLabel,
  Radio,
  MenuItem,
  Select,
  InputLabel,
  Box,
  Typography,
  Alert,
  Checkbox,
  FormGroup,
} from '@mui/material';

const SandboxRequestForm = ({ open, onClose, onSubmit, systemName, system }) => {
  const [formData, setFormData] = useState({
    sandboxType: 'virtual',
    systemName: systemName || '',
    numberOfPages: '',
    // Virtual fields
    connectorType: 'Other',
    description: '',
    // Live fields
    environmentUrl: '',
    credentials: '',
    datasetSize: 'small',
    environmentType: 'virtual',
    selectedEndpoints: [],
  });

  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [availableEndpoints, setAvailableEndpoints] = useState([]);

  // Parse endpoints from system when modal opens
  useEffect(() => {
    if (open && system?.url_endpoints) {
      try {
        // Try parsing as JSON first
        const parsed = JSON.parse(system.url_endpoints);
        const endpoints = Array.isArray(parsed) ? parsed : [parsed];
        setAvailableEndpoints(endpoints.map((ep, idx) => ({
          id: idx,
          path: ep.path || ep,
          method: ep.method || 'GET',
          description: ep.description || '',
        })));
      } catch {
        // If not JSON, split by newlines
        const endpoints = system.url_endpoints
          .split('\n')
          .filter(line => line.trim())
          .map((line, idx) => ({
            id: idx,
            path: line.trim(),
            method: 'GET',
            description: '',
          }));
        setAvailableEndpoints(endpoints);
      }
    } else {
      setAvailableEndpoints([]);
    }
  }, [open, system]);

  const handleChange = (field) => (event) => {
    setFormData({
      ...formData,
      [field]: event.target.value,
    });
    // Clear error for this field
    if (errors[field]) {
      setErrors({
        ...errors,
        [field]: '',
      });
    }
  };

  const handleEndpointToggle = (endpointId) => {
    setFormData(prev => {
      const selected = prev.selectedEndpoints.includes(endpointId)
        ? prev.selectedEndpoints.filter(id => id !== endpointId)
        : [...prev.selectedEndpoints, endpointId];
      return { ...prev, selectedEndpoints: selected };
    });
  };

  const validate = () => {
    const newErrors = {};

    if (!formData.systemName.trim()) {
      newErrors.systemName = 'System name is required';
    }

    if (!formData.numberOfPages || formData.numberOfPages <= 0) {
      newErrors.numberOfPages = 'Number of pages must be greater than 0';
    }

    if (formData.sandboxType === 'virtual') {
      if (!formData.description.trim()) {
        newErrors.description = 'Description is required for virtual sandbox';
      }
    } else {
      // Live sandbox validations
      if (!formData.environmentUrl.trim()) {
        newErrors.environmentUrl = 'Environment URL is required for live sandbox';
      }
      if (!formData.credentials.trim()) {
        newErrors.credentials = 'Credentials are required for live sandbox';
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async () => {
    if (!validate()) {
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        sandbox_type: formData.sandboxType,
        system_name: formData.systemName,
        number_of_pages: parseInt(formData.numberOfPages, 10),
      };

      if (formData.sandboxType === 'virtual') {
        payload.connector_type = formData.connectorType;
        payload.description = formData.description;
      } else {
        payload.environment_url = formData.environmentUrl;
        payload.credentials = formData.credentials;
        payload.dataset_size = formData.datasetSize;
        payload.environment_type = formData.environmentType;
      }

      // Add selected endpoints if any
      if (formData.selectedEndpoints.length > 0) {
        const selectedEndpointPaths = formData.selectedEndpoints.map(id => {
          const endpoint = availableEndpoints.find(ep => ep.id === id);
          return endpoint ? endpoint.path : null;
        }).filter(Boolean);
        payload.selected_endpoints = selectedEndpointPaths;
      }

      await onSubmit(payload);
      handleClose();
    } catch (error) {
      setErrors({
        submit: error.response?.data?.message || 'Failed to submit request. Please try again.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    setFormData({
      sandboxType: 'virtual',
      systemName: systemName || '',
      numberOfPages: '',
      connectorType: 'Other',
      description: '',
      environmentUrl: '',
      credentials: '',
      datasetSize: 'small',
      environmentType: 'virtual',
      selectedEndpoints: [],
    });
    setErrors({});
    onClose();
  };

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="md" fullWidth>
      <DialogTitle>Request Lab Access</DialogTitle>
      <DialogContent>
        <Box sx={{ pt: 2, display: 'flex', flexDirection: 'column', gap: 3 }}>
          {errors.submit && (
            <Alert severity="error" onClose={() => setErrors({ ...errors, submit: '' })}>
              {errors.submit}
            </Alert>
          )}

          <TextField
            label="System Name"
            value={formData.systemName}
            onChange={handleChange('systemName')}
            error={!!errors.systemName}
            helperText={errors.systemName}
            fullWidth
            required
          />

          <TextField
            label="Number of Pages"
            type="number"
            value={formData.numberOfPages}
            onChange={handleChange('numberOfPages')}
            error={!!errors.numberOfPages}
            helperText={errors.numberOfPages || 'Estimated number of pages for this integration'}
            fullWidth
            required
            inputProps={{ min: 1 }}
          />

          <FormControl component="fieldset">
            <FormLabel component="legend">Sandbox Type *</FormLabel>
            <RadioGroup
              row
              value={formData.sandboxType}
              onChange={handleChange('sandboxType')}
            >
              <FormControlLabel value="virtual" control={<Radio />} label="Virtual" />
              <FormControlLabel value="live" control={<Radio />} label="Live" />
            </RadioGroup>
          </FormControl>

          {/* Endpoint Selection */}
          {availableEndpoints.length > 0 && (
            <Box sx={{ 
              border: '1px solid #e0e0e0', 
              borderRadius: '8px', 
              p: 2,
              backgroundColor: '#f9fafb'
            }}>
              <FormLabel component="legend" sx={{ mb: 1, fontWeight: 600 }}>
                Select Endpoints (Optional)
              </FormLabel>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                Choose which API endpoints you need access to. Leave unchecked to request all endpoints.
              </Typography>
              <FormGroup>
                {availableEndpoints.map((endpoint) => (
                  <FormControlLabel
                    key={endpoint.id}
                    control={
                      <Checkbox
                        checked={formData.selectedEndpoints.includes(endpoint.id)}
                        onChange={() => handleEndpointToggle(endpoint.id)}
                      />
                    }
                    label={
                      <Box>
                        <Typography variant="body2" sx={{ fontWeight: 500, fontFamily: 'monospace' }}>
                          {endpoint.method} {endpoint.path}
                        </Typography>
                        {endpoint.description && (
                          <Typography variant="caption" color="text.secondary">
                            {endpoint.description}
                          </Typography>
                        )}
                      </Box>
                    }
                  />
                ))}
              </FormGroup>
            </Box>
          )}

          {formData.sandboxType === 'virtual' ? (
            <>
              <FormControl fullWidth>
                <InputLabel>Connector Type</InputLabel>
                <Select
                  value={formData.connectorType}
                  onChange={handleChange('connectorType')}
                  label="Connector Type"
                >
                  <MenuItem value="SIEM">SIEM</MenuItem>
                  <MenuItem value="SOAR">SOAR</MenuItem>
                  <MenuItem value="EDR">EDR</MenuItem>
                  <MenuItem value="ITSM">ITSM</MenuItem>
                  <MenuItem value="IAM">IAM</MenuItem>
                  <MenuItem value="Other">Other</MenuItem>
                </Select>
              </FormControl>

              <TextField
                label="Description"
                value={formData.description}
                onChange={handleChange('description')}
                error={!!errors.description}
                helperText={errors.description || 'Describe your use case and requirements'}
                fullWidth
                required
                multiline
                rows={4}
              />
            </>
          ) : (
            <>

              <FormControl fullWidth>
                <InputLabel>Dataset Size</InputLabel>
                <Select
                  value={formData.datasetSize}
                  onChange={handleChange('datasetSize')}
                  label="Dataset Size"
                >
                  <MenuItem value="small">Small (&lt; 1GB)</MenuItem>
                  <MenuItem value="medium">Medium (1-10GB)</MenuItem>
                  <MenuItem value="large">Large (&gt; 10GB)</MenuItem>
                </Select>
              </FormControl>

              <FormControl fullWidth>
                <InputLabel>Environment Type</InputLabel>
                <Select
                  value={formData.environmentType}
                  onChange={handleChange('environmentType')}
                  label="Environment Type"
                >
                  <MenuItem value="virtual">Virtual</MenuItem>
                  <MenuItem value="live">Live</MenuItem>
                </Select>
              </FormControl>
            </>
          )}

          <Alert severity="info">
            <Typography variant="body2">
              Your request will be sent to the superadmin for review. A support ticket will be
              created automatically, and you'll receive a notification once your request is
              processed.
            </Typography>
          </Alert>
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={handleClose} disabled={submitting}>
          Cancel
        </Button>
        <Button onClick={handleSubmit} variant="contained" disabled={submitting}>
          {submitting ? 'Submitting...' : 'Submit Request'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default SandboxRequestForm;