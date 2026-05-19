import React from 'react';
import { Navigate } from 'react-router-dom';
import LabValidation from "./LabValidation";
import AuthGuard from "../../components/AuthGuard/AuthGuard";
import { useAuth } from "../../common/hooks/useAuth";

// Component to check if user is authenticated for lab validation access
const LabValidationGuard = ({ children }) => {
  // TEMPORARILY DISABLED - Always allow access
  return children;

  const { user, loading } = useAuth();
  
  if (loading) {
    return <div>Loading...</div>;
  }
  
  // Check if user is authenticated
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  
  // Allow all authenticated users to access lab validation
  return children;
};

const LabValidationRoutes = [
  {
    path: "lab-validation",
    element: (
      <AuthGuard>
        <LabValidationGuard>
          <LabValidation />
        </LabValidationGuard>
      </AuthGuard>
    )
  }
];

export default LabValidationRoutes;