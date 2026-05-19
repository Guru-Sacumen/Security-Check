import React from 'react';
import { Navigate } from 'react-router-dom';
import AIMonitoringPage from "./AIMonitoringPage";
import AuthGuard from "../../components/AuthGuard/AuthGuard";
import { useAuth } from "../../common/hooks/useAuth";

// Component to check if user has proper role for agentic monitor access
const AgenticMonitorGuard = ({ children }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return <div>Loading...</div>;
  }

  // Check if user is authenticated
  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // Allow all authenticated users to access agentic monitor
  return children;
};

const AgenticMonitorRoutes = [
  {
    path: "agentic-monitor",
    element: (
      <AuthGuard>
        {/* <AgenticMonitorGuard> */}
          <AIMonitoringPage />
        {/* </AgenticMonitorGuard> */}
      </AuthGuard>
    )
  }
];

export default AgenticMonitorRoutes;