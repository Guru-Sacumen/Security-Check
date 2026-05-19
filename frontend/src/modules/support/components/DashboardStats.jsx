import React from 'react';
import { Box, Typography, Card, CardContent } from '@mui/material';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';

const STATUS_COLORS = {
  // Display values from backend
  'Backlog': '#6B7280',
  'To Do': '#F59E0B',
  'In Progress': '#3B82F6',
  'Resolved': '#10B981',
  'Closed': '#7C3AED',
  // Legacy uppercase values for backward compatibility
  'BACKLOG': '#6B7280',
  'TO DO': '#F59E0B',
  'TODO': '#F59E0B',
  'IN_PROGRESS': '#3B82F6',
  'RESOLVED': '#10B981',
  'CLOSED': '#7C3AED',
};

const PRIORITY_COLORS = {
  LOW: '#6B7280',
  MEDIUM: '#3B82F6',
  HIGH: '#F59E0B',
  CRITICAL: '#DC2626',
};

// Category color mapping - supports both old DB values and new display values
const CATEGORY_COLOR_MAP = {
  // Old DB values (snake_case)
  'pre_built_connectors': '#3B82F6',
  'lab': '#6366F1',
  'agentic_monitor': '#F59E0B',
  'automated_testing': '#F97316',
  'support': '#10B981',
  // New display values
  'Pre-Built Connectors': '#3B82F6',
  'Lab': '#6366F1',
  'Agentic Monitor': '#F59E0B',
  'Automated Testing': '#F97316',
  'Support': '#10B981',
};

// Backward compatibility: Map old DB values to new display values
const MODULE_DB_TO_DISPLAY = {
  'pre_built_connectors': 'Pre-Built Connectors',
  'lab': 'Lab',
  'automated_testing': 'Automated Testing',
  'agentic_monitor': 'Agentic Monitor',
  'support': 'Support',
};

const DashboardStats = ({ stats, hideTitle = false }) => {
  if (!stats) {
    return null;
  }

  // Helper to convert module enum values to display names with backward compatibility
  const getCategoryDisplayName = (moduleName) => {
    return MODULE_DB_TO_DISPLAY[moduleName] || moduleName;
  };

  const priorityData = Object.entries(stats.priority || {}).map(([name, value]) => ({
    name,
    value,
  }));

  const statusData = Object.entries(stats.status || {}).map(([name, value]) => ({
    name,
    value,
  }));

  const categoryData = Object.entries(stats.category || {}).reduce((acc, [name, value]) => {
    const displayName = getCategoryDisplayName(name);
    
    // If this display name already exists, aggregate the values
    const existingIndex = acc.findIndex(item => item.name === displayName);
    if (existingIndex >= 0) {
      acc[existingIndex].value += value;
    } else {
      acc.push({
        name: displayName,
        value,
        originalName: name,
      });
    }
    
    return acc;
  }, []);

  // Utility to safely resolve a color by name or index from an object or array
  const resolveColor = (entry, index, palette) => {
    if (Array.isArray(palette)) {
      return palette[index % palette.length];
    }
    // For category data, use originalName if available (snake_case), otherwise use name
    const key = entry.originalName || entry.name || entry;
    return palette?.[key] || '#CBD5E1';
  };

  const CustomLegend = ({ data, colors }) => (
    <Box sx={{ 
      display: 'flex', 
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: { xs: 1.5, sm: 2 },
      mt: 1.5,
      px: 1,
    }}>
      {data.filter(item => item.value > 0).map((entry, index) => (
        <Box key={`legend-${index}`} sx={{ 
          display: 'flex', 
          alignItems: 'center',
          gap: 0.75,
        }}>
          <Box sx={{
            width: 10,
            height: 10,
            borderRadius: '50%',
            backgroundColor: resolveColor(entry, index, colors),
          }} />
          <Typography variant="body2" sx={{ 
            fontSize: '0.75rem',
            color: '#6B7280',
            fontWeight: 500,
          }}>
            {entry.name}
          </Typography>
        </Box>
      ))}
    </Box>
  );

  const StatCard = ({ title, data, colors }) => {
    const hasData = data && data.length > 0 && data.some(item => item.value > 0);

    return (
      <Card sx={{ 
        borderRadius: '12px',
        border: '1px solid #E5E7EB',
        boxShadow: '0 2px 4px rgba(0,0,0,0.06)',
        height: '100%',
        minHeight: { xs: 270, md: 290 },
        backgroundColor: '#FFFFFF',
      }}>
        <CardContent sx={{ p: { xs: 2, sm: 2.25, md: 2.5 } }}>
          <Typography variant="subtitle2" sx={{ 
            fontWeight: 700,
            color: '#1F2937',
            mb: 1.5,
            fontSize: '0.75rem',
            textTransform: 'uppercase',
            letterSpacing: '0.8px',
          }}>
            {title}
          </Typography>
          {hasData ? (
            <Box>
              <Box sx={{ 
                display: 'flex', 
                justifyContent: 'center',
                alignItems: 'center',
                minHeight: { xs: 150, sm: 160, md: 170 },
              }}>
                <ResponsiveContainer width="100%" height={170}>
                  <PieChart>
                    <Pie
                      data={data}
                      cx="50%"
                      cy="50%"
                      innerRadius={44}
                      outerRadius={70}
                      fill="#8884d8"
                      dataKey="value"
                      paddingAngle={3}
                    >
                      {data.map((entry, index) => (
                        <Cell 
                          key={`cell-${index}`} 
                          fill={resolveColor(entry, index, colors)} 
                        />
                      ))}
                    </Pie>
                    <Tooltip 
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #E5E7EB',
                        borderRadius: '8px',
                        padding: '8px 12px',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </Box>
              <CustomLegend data={data} colors={colors} />
            </Box>
          ) : (
            <Box sx={{ 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center',
              minHeight: { xs: 150, sm: 160, md: 170 },
              color: '#9CA3AF',
            }}>
              <Typography variant="body2" sx={{ fontSize: '0.875rem', fontWeight: 500 }}>No data available</Typography>
            </Box>
          )}
        </CardContent>
      </Card>
    );
  };

  return (
    <Box sx={{ mb: 0 }}>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: '1fr',
            md: 'repeat(3, 1fr)',
          },
          gap: { xs: 2, sm: 2.5, md: 3 },
          alignItems: 'stretch',
        }}
      >
        <StatCard 
          title="By Status" 
          data={statusData} 
          colors={STATUS_COLORS} 
        />
        <StatCard 
          title="By Priority" 
          data={priorityData} 
          colors={PRIORITY_COLORS} 
        />
        <StatCard 
          title="By Category" 
          data={categoryData} 
          colors={CATEGORY_COLOR_MAP} 
        />
      </Box>
    </Box>
  );
};

export default DashboardStats;
