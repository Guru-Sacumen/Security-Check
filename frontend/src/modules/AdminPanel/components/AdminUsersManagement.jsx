import React, { useState, useEffect } from "react";
import {
  Box,
  Typography,
  Card,
  CardContent,
  Avatar,
  Chip,
} from "@mui/material";
import { People, People as PeopleIcon } from "@mui/icons-material";

function AdminUsersManagement({
  fetchAdminUsersList,
  currentTenant,
  token,
  onShowSuccess,
  onShowError,
}) {
  const [loading, setLoading] = useState(false);
  const [adminUsers, setAdminUsers] = useState([]);

  // Fetch admin users when component mounts or tenant changes
  useEffect(() => {
    const loadAdminUsers = async () => {
      setLoading(true);
      try {
        const data = await fetchAdminUsersList(currentTenant);
        setAdminUsers(data || []);
      } catch (error) {
        onShowError?.("Failed to load admin users");
      } finally {
        setLoading(false);
      }
    };

    if (currentTenant) {
      loadAdminUsers();
    }
  }, [currentTenant, fetchAdminUsersList, onShowError]);

  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", p: 4 }}>
        <Typography>Loading admin users...</Typography>
      </Box>
    );
  }

  return (
    <>
      {/* Header Section */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          mb: 3,
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
          <Box
            sx={{
              width: 32,
              height: 32,
              borderRadius: "0.375rem",
              background: "linear-gradient(135deg, #f59e0b 0%, #d97706 100%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              // boxShadow: '0 1px 3px rgba(0, 0, 0, 0.1), 0 1px 2px rgba(0, 0, 0, 0.06)'
            }}
          >
            <PeopleIcon sx={{ fontSize: 16, color: "#ffffff" }} />
          </Box>
          <Box>
            <Typography
              variant="h6"
              fontWeight={500}
              sx={{ color: "#1f2937", fontSize: "0.875rem" }}
            >
              Admin Users
            </Typography>
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ fontSize: "0.75rem" }}
            >
              {adminUsers.length} admin
            </Typography>
          </Box>
        </Box>
      </Box>

      {/* Admin Users List */}
      {adminUsers.length > 0 ? (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
          {adminUsers.map((admin, index) => (
            <Box
              key={admin.id}
              sx={{
                p: 1,
                borderRadius: "0.5rem",
                backgroundColor: "#ffffff",
                transition: "all 0.2s ease",
                "&:hover": {
                  transform: "translateY(-2px)",
                  boxShadow:
                    "0 4px 6px rgba(0, 0, 0, 0.1), 0 2px 4px rgba(0, 0, 0, 0.06)",
                },
                border: "1px solid #d4d4d4",
              }}
            >
              <Box
                sx={{ display: "flex", alignItems: "center", gap: 3, mb: 2 }}
              >
                <Avatar
                  sx={{
                    bgcolor: "#f59e0b",
                    width: 32,
                    height: 32,
                    fontSize: "0.875rem",
                    fontWeight: 500,
                  }}
                >
                  {admin.full_name
                    ? admin.full_name.charAt(0).toUpperCase()
                    : admin.email.charAt(0).toUpperCase()}
                </Avatar>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography
                    variant="body1"
                    fontWeight={500}
                    sx={{
                      mb: 0.25,
                      display: "flex",
                      alignItems: "center",
                      gap: 2,
                      fontSize: "0.875rem",
                      color: "#1f2937",
                    }}
                  >
                    {admin.full_name || "No Name"}
                    {index === 0 && (
                      <Chip
                        label="Primary"
                        size="small"
                        color="primary"
                        variant="filled"
                        sx={{ fontSize: "0.7rem", height: 20, fontWeight: 500 }}
                      />
                    )}
                  </Typography>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ fontSize: "0.75rem" }}
                  >
                    {admin.email}
                  </Typography>
                </Box>
              </Box>
            </Box>
          ))}
        </Box>
      ) : (
        <Box
          sx={{
            textAlign: "center",
            py: 8,
            color: "#6b7280",
          }}
        >
          <Typography variant="h6" component="div" gutterBottom>
            No Admin Users Found
          </Typography>
          <Typography
            variant="body2"
            color="text.secondary"
            component="div"
            sx={{ mb: 3 }}
          >
            There are no admin users in this tenant yet.
          </Typography>
        </Box>
      )}
    </>
  );
}

export default AdminUsersManagement;
