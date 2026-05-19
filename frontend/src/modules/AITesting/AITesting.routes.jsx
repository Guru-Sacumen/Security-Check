import React from 'react';
import { Navigate } from 'react-router-dom';
import AITesting from "./AITesting";
import AuthGuard from "../../components/AuthGuard/AuthGuard";
import { useAuth } from "../../common/hooks/useAuth";

// Component to check if user has proper role for automated testing access
const AutomatedTestingGuard = ({ children }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return <div>Loading...</div>;
  }

  // Check if user is authenticated
  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // Allow all authenticated users to access automated testing
  return children;
};

const AITestingRoutes = [
  {
    path: "automated-testing",
    element: (
      <AuthGuard>
        {/* <AutomatedTestingGuard> */}
          <AITesting />
        {/* </AutomatedTestingGuard> */}
      </AuthGuard>
    )
  }
];

export default AITestingRoutes;